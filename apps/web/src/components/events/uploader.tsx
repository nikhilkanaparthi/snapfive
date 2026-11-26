'use client';

import { ALLOWED_PHOTO_TYPES, MAX_PHOTO_BYTES, UPLOAD_PART_BYTES } from '@snap5/shared';
import AwsS3 from '@uppy/aws-s3';
import Uppy from '@uppy/core';
// Deep import: the package barrel pulls in every Uppy UI plugin (drag-drop, etc.).
import DashboardModal from '@uppy/react/lib/DashboardModal.js';
import '@uppy/core/dist/style.min.css';
import '@uppy/dashboard/dist/style.min.css';
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';

type Meta = { albumId: string };

/**
 * Resumable, direct-to-storage multipart upload. The API only hands out
 * short-lived signed part URLs after checking permission + quota; the photo
 * bytes go straight from the browser to R2/MinIO.
 */
export function Uploader({
  eventId,
  albumId,
  albumName,
  open,
  onClose,
  onUploaded,
}: {
  eventId: string;
  albumId: string;
  albumName: string;
  open: boolean;
  onClose: () => void;
  onUploaded: () => void;
}) {
  const [uppy] = useState(() =>
    new Uppy<Meta, Record<string, never>>({
      autoProceed: false,
      restrictions: {
        maxFileSize: MAX_PHOTO_BYTES,
        allowedFileTypes: [...ALLOWED_PHOTO_TYPES, '.heic', '.heif'],
        maxNumberOfFiles: 2000,
      },
    }).use(AwsS3, {
      shouldUseMultipart: true,
      limit: 4,
      getChunkSize: () => UPLOAD_PART_BYTES,
      async createMultipartUpload(file) {
        const type =
          file.type && file.type !== 'application/octet-stream'
            ? file.type
            : guessType(file.name ?? '');
        try {
          const r = await api<{ photoId: string; uploadId: string }>(`/events/${eventId}/uploads`, {
            method: 'POST',
            body: {
              albumId: file.meta.albumId,
              filename: file.name,
              size: file.size,
              contentType: type,
            },
          });
          // We use the photo id as the "key": the server derives the real object key itself.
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
          body: {
            uploadId,
            parts: parts.map((p) => ({ PartNumber: p.PartNumber!, ETag: p.ETag! })),
          },
        });
        return {};
      },
      async abortMultipartUpload(_file, { key, uploadId }) {
        await api(`/uploads/${key}?uploadId=${encodeURIComponent(uploadId ?? '')}`, {
          method: 'DELETE',
        }).catch(() => undefined);
      },
    }),
  );

  useEffect(() => {
    uppy.setMeta({ albumId });
  }, [uppy, albumId]);

  useEffect(() => {
    const done = () => onUploaded();
    uppy.on('complete', done);
    return () => {
      uppy.off('complete', done);
    };
  }, [uppy, onUploaded]);

  useEffect(() => () => uppy.destroy(), [uppy]);

  return (
    <DashboardModal
      uppy={uppy}
      open={open}
      onRequestClose={onClose}
      closeModalOnClickOutside
      proudlyDisplayPoweredByUppy={false}
      note={`Uploading to “${albumName}” · JPEG, PNG, HEIC, WebP · up to 100 MB each`}
      theme="light"
    />
  );
}

function guessType(name: string) {
  const ext = name.toLowerCase().split('.').pop();
  return ext === 'heic'
    ? 'image/heic'
    : ext === 'heif'
      ? 'image/heif'
      : ext === 'png'
        ? 'image/png'
        : ext === 'webp'
          ? 'image/webp'
          : 'image/jpeg';
}
