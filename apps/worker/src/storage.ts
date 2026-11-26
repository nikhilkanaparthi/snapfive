import {
  DeleteObjectsCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import type { WorkerEnv } from './env';

export type Variant = 'original' | 'web' | 'thumb' | 'zip' | 'decor';
export const objectKey = (ws: string, ev: string, variant: Variant, key: string, ext = '') =>
  `tenants/${ws}/events/${ev}/${variant}/${key}${ext}`;

export interface Store {
  get(key: string, maxBytes: number): Promise<Buffer>;
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  deleteMany(keys: string[]): Promise<void>;
}

export function s3Store(env: WorkerEnv): Store {
  const s3 = new S3Client({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    forcePathStyle: true,
    credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
  });
  const Bucket = env.S3_BUCKET;
  return {
    async get(Key, maxBytes) {
      const r = await s3.send(new GetObjectCommand({ Bucket, Key }));
      if ((r.ContentLength ?? 0) > maxBytes) throw new Error('object larger than expected');
      const bytes = await r.Body!.transformToByteArray();
      if (bytes.byteLength > maxBytes) throw new Error('object larger than expected');
      return Buffer.from(bytes);
    },
    async put(Key, Body, ContentType) {
      // Private object; served only through short-lived signed URLs.
      await s3.send(
        new PutObjectCommand({
          Bucket,
          Key,
          Body,
          ContentType,
          CacheControl: 'private, max-age=86400',
        }),
      );
    },
    async deleteMany(keys) {
      if (!keys.length) return;
      await s3.send(
        new DeleteObjectsCommand({
          Bucket,
          Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true },
        }),
      );
    },
  };
}
