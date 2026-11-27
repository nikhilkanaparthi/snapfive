'use client';

import { MAX_PHOTO_BYTES, UPLOAD_PART_BYTES } from '@snap5/shared';
import AwsS3 from '@uppy/aws-s3';
import Uppy, { type UppyFile } from '@uppy/core';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError, type Quota } from '@/lib/api';

type Meta = { albumId: string };
type U = Uppy<Meta, Record<string, never>>;

export type ItemStatus = 'queued' | 'uploading' | 'paused' | 'done' | 'error';
export interface UploadItem {
  id: string;
  name: string;
  size: number;
  albumId: string;
  status: ItemStatus;
  percent: number;
  error?: string;
  preview?: string;
}
export interface Rejection {
  name: string;
  reason: string;
}

const EXT_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
};
/** Types the browser can preview directly (HEIC can't be shown before processing). */
const PREVIEWABLE = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function typeOf(file: File): string | null {
  const ext = file.name.toLowerCase().split('.').pop() ?? '';
  const byExt = EXT_TYPES[ext];
  if (file.type && Object.values(EXT_TYPES).includes(file.type)) return file.type;
  return byExt ?? null;
}

function createUppy(eventId: string): U {
  return new Uppy<Meta, Record<string, never>>({
    autoProceed: true,
    allowMultipleUploadBatches: true,
    restrictions: { maxFileSize: MAX_PHOTO_BYTES, maxNumberOfFiles: 5000 },
  }).use(AwsS3, {
    shouldUseMultipart: true,
    limit: 4, // files in flight; each streams its parts directly to storage
    retryDelays: [0, 1000, 3000, 5000, 10000],
    getChunkSize: () => UPLOAD_PART_BYTES,
    async createMultipartUpload(file) {
      try {
        const r = await api<{ photoId: string; uploadId: string }>(`/events/${eventId}/uploads`, {
          method: 'POST',
          body: {
            albumId: file.meta.albumId,
            filename: file.name,
            size: file.size,
            contentType: file.type,
          },
        });
        // Our "key" is the photo id: the server derives the real object key itself.
        return { uploadId: r.uploadId, key: r.photoId };
      } catch (e) {
        throw new Error(e instanceof ApiError ? e.message : 'Could not start upload');
      }
    },
    async signPart(_file, { key, uploadId, partNumber }) {
      const r = await api<{ url: string }>(
        `/uploads/${key}/parts/${partNumber}?uploadId=${encodeURIComponent(uploadId)}`,
      );
      return { method: 'PUT', url: r.url };
    },
    async listParts() {
      return [];
    },
    async completeMultipartUpload(_file, { key, uploadId, parts }) {
      await api(`/uploads/${key}/complete`, {
        method: 'POST',
        body: { uploadId, parts: parts.map((p) => ({ PartNumber: p.PartNumber!, ETag: p.ETag! })) },
      });
      return {};
    },
    async abortMultipartUpload(_file, { key, uploadId }) {
      await api(`/uploads/${key}?uploadId=${encodeURIComponent(uploadId ?? '')}`, {
        method: 'DELETE',
      }).catch(() => undefined);
    },
  });
}

function toItem(f: UppyFile<Meta, Record<string, never>>, preview?: string): UploadItem {
  const p = f.progress;
  const status: ItemStatus = f.error
    ? 'error'
    : p.uploadComplete
      ? 'done'
      : f.isPaused
        ? 'paused'
        : p.uploadStarted
          ? 'uploading'
          : 'queued';
  return {
    id: f.id,
    name: f.name ?? 'photo',
    size: f.size ?? 0,
    albumId: f.meta.albumId,
    status,
    percent: status === 'done' ? 100 : (p.percentage ?? 0),
    error: f.error ?? undefined,
    preview,
  };
}

/**
 * The upload engine behind the upload panel: Uppy (resumable, direct-to-
 * storage multipart) wrapped with pre-flight checks, live speed/ETA, pause/
 * resume/retry, offline awareness and a leave-page guard.
 */
export function useUploader({
  eventId,
  quota,
  onUploaded,
}: {
  eventId: string;
  quota: Quota | null;
  onUploaded: () => void;
}) {
  const [uppy, setUppy] = useState<U | null>(null);
  const [items, setItems] = useState<UploadItem[]>([]);
  const [rejections, setRejections] = useState<Rejection[]>([]);
  const [online, setOnline] = useState(true);
  const [speed, setSpeed] = useState(0); // bytes/s, smoothed
  const previews = useRef(new Map<string, string>());
  const onUploadedRef = useRef(onUploaded);
  onUploadedRef.current = onUploaded;

  // Create/destroy inside the effect: safe under React's dev double-mount.
  useEffect(() => {
    const u = createUppy(eventId);
    let frame = 0;
    const sync = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() =>
        setItems(u.getFiles().map((f) => toItem(f, previews.current.get(f.id)))),
      );
    };
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const uploaded = () => {
      // Refresh the gallery at most every 2s while a batch is landing.
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => onUploadedRef.current(), 2000);
    };
    const removed = (f: UppyFile<Meta, Record<string, never>> | undefined) => {
      if (!f) return;
      const url = previews.current.get(f.id);
      if (url) URL.revokeObjectURL(url);
      previews.current.delete(f.id);
    };
    u.on('state-update', sync);
    u.on('upload-success', uploaded);
    u.on('complete', () => onUploadedRef.current());
    u.on('file-removed', removed);
    u.on('is-offline', () => setOnline(false));
    u.on('is-online', () => setOnline(true));
    setUppy(u);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(refreshTimer);
      previews.current.forEach((url) => URL.revokeObjectURL(url));
      previews.current.clear();
      u.destroy();
      setItems([]);
    };
  }, [eventId]);

  const totals = useMemo(() => {
    const active = items.filter((i) => i.status !== 'error');
    const bytes = active.reduce((n, i) => n + i.size, 0);
    const done = active.reduce((n, i) => n + (i.size * i.percent) / 100, 0);
    return {
      count: items.length,
      done: items.filter((i) => i.status === 'done').length,
      failed: items.filter((i) => i.status === 'error').length,
      uploading: items.some((i) => i.status === 'uploading' || i.status === 'queued'),
      paused:
        items.length > 0 &&
        items.every((i) => i.status === 'paused' || i.status === 'done' || i.status === 'error') &&
        items.some((i) => i.status === 'paused'),
      bytes,
      bytesDone: done,
      percent: bytes ? Math.round((done / bytes) * 100) : 0,
    };
  }, [items]);

  // Smoothed throughput for speed / time-left.
  const last = useRef({ t: 0, b: 0 });
  useEffect(() => {
    if (!totals.uploading) {
      setSpeed(0);
      last.current = { t: 0, b: 0 };
      return;
    }
    const id = setInterval(() => {
      const now = performance.now();
      const prev = last.current;
      if (prev.t) {
        const inst = Math.max(0, (totals.bytesDone - prev.b) / ((now - prev.t) / 1000));
        setSpeed((s) => (s ? s * 0.7 + inst * 0.3 : inst));
      }
      last.current = { t: now, b: totals.bytesDone };
    }, 1000);
    return () => clearInterval(id);
  }, [totals.uploading, totals.bytesDone]);
  const etaSeconds = speed > 0 ? (totals.bytes - totals.bytesDone) / speed : null;

  // Don't lose an in-flight batch to an accidental tab close.
  useEffect(() => {
    if (!totals.uploading) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [totals.uploading]);

  /** Pre-flight: type, size, duplicates and storage — before anything uploads. */
  const addFiles = useCallback(
    (files: File[], albumId: string) => {
      if (!uppy) return;
      const rejected: Rejection[] = [];
      const pending = uppy
        .getFiles()
        .filter((f) => !f.progress.uploadComplete && !f.error)
        .reduce((n, f) => n + (f.size ?? 0), 0);
      let room = quota ? quota.limitBytes - quota.usedBytes - pending : Infinity;
      for (const file of files) {
        if (file.name.startsWith('.')) continue; // .DS_Store and friends from folder picks
        const type = typeOf(file);
        if (!type) {
          rejected.push({
            name: file.name,
            reason: 'Not a supported photo (JPEG, PNG, HEIC, WebP)',
          });
          continue;
        }
        if (file.size === 0) {
          rejected.push({ name: file.name, reason: 'Empty file' });
          continue;
        }
        if (file.size > MAX_PHOTO_BYTES) {
          rejected.push({ name: file.name, reason: 'Larger than 100 MB' });
          continue;
        }
        if (file.size > room) {
          rejected.push({ name: file.name, reason: 'Not enough storage left on your plan' });
          continue;
        }
        try {
          const id = uppy.addFile({
            name: file.name,
            type,
            data: file,
            meta: { albumId },
            source: 'snap5',
          });
          room -= file.size;
          if (PREVIEWABLE.has(type)) previews.current.set(id, URL.createObjectURL(file));
        } catch (e) {
          const msg = (e as Error).message ?? '';
          rejected.push({
            name: file.name,
            reason: /duplicate/i.test(msg) ? 'Already in this upload' : msg || 'Could not add',
          });
        }
      }
      setRejections((r) => [...rejected, ...r].slice(0, 200));
    },
    [uppy, quota],
  );

  return {
    ready: Boolean(uppy),
    items,
    totals,
    speed,
    etaSeconds,
    online,
    rejections,
    addFiles,
    clearRejections: () => setRejections([]),
    pauseAll: () => uppy?.pauseAll(),
    resumeAll: () => uppy?.resumeAll(),
    retryAll: () => void uppy?.retryAll(),
    retry: (id: string) => void uppy?.retryUpload(id),
    remove: (id: string) => uppy?.removeFile(id),
    cancelAll: () => uppy?.cancelAll(),
    clearFinished: () =>
      uppy?.removeFiles(items.filter((i) => i.status === 'done').map((i) => i.id)),
  };
}
export type Uploader = ReturnType<typeof useUploader>;
