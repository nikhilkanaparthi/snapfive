'use client';

import { api } from './api';

/**
 * Minimal direct-to-storage multipart upload (used for décor; photos use
 * Uppy). The API signs each part after checking permission; bytes go straight
 * from the browser to storage.
 */
export async function multipartUpload(
  file: File,
  start: () => Promise<{ id: string; uploadId: string; partSize: number }>,
  routes: {
    part: (id: string, n: number, uploadId: string) => string;
    complete: (id: string) => string;
    abort: (id: string, uploadId: string) => string;
  },
  onProgress?: (fraction: number) => void,
) {
  const { id, uploadId, partSize } = await start();
  const parts: { PartNumber: number; ETag: string }[] = [];
  const total = Math.max(1, Math.ceil(file.size / partSize));
  try {
    for (let n = 1; n <= total; n++) {
      const { url } = await api<{ url: string }>(routes.part(id, n, uploadId));
      const res = await fetch(url, {
        method: 'PUT',
        body: file.slice((n - 1) * partSize, n * partSize),
      });
      if (!res.ok) throw new Error(`Upload failed (${res.status})`);
      parts.push({ PartNumber: n, ETag: res.headers.get('ETag') ?? '' });
      onProgress?.(n / total);
    }
    await api(routes.complete(id), { method: 'POST', body: { uploadId, parts } });
    return id;
  } catch (e) {
    await api(routes.abort(id, uploadId), { method: 'DELETE' }).catch(() => undefined);
    throw e;
  }
}
