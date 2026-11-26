import {
  AbortMultipartUploadCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import type { Readable } from 'node:stream';
import type { WorkerEnv } from './env';

export type Variant = 'original' | 'web' | 'thumb' | 'zip' | 'decor';
export const objectKey = (ws: string, ev: string, variant: Variant, key: string, ext = '') =>
  `tenants/${ws}/events/${ev}/${variant}/${key}${ext}`;

export interface Store {
  get(key: string, maxBytes: number): Promise<Buffer>;
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  deleteMany(keys: string[]): Promise<void>;
  getStream(key: string): Promise<Readable>;
  putStream(key: string, body: Readable, contentType: string): Promise<void>;
  listPrefix(prefix: string): Promise<string[]>;
  abortUpload(key: string, uploadId: string): Promise<void>;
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
      for (let i = 0; i < keys.length; i += 1000) {
        const chunk = keys.slice(i, i + 1000);
        if (chunk.length)
          await s3.send(
            new DeleteObjectsCommand({
              Bucket,
              Delete: { Objects: chunk.map((Key) => ({ Key })), Quiet: true },
            }),
          );
      }
    },
    async getStream(Key) {
      const r = await s3.send(new GetObjectCommand({ Bucket, Key }));
      return r.Body as Readable;
    },
    async putStream(Key, Body, ContentType) {
      await new Upload({
        client: s3,
        params: { Bucket, Key, Body, ContentType },
        queueSize: 4,
        partSize: 16 * 1024 * 1024,
      }).done();
    },
    async listPrefix(Prefix) {
      const keys: string[] = [];
      let token: string | undefined;
      do {
        const r = await s3.send(
          new ListObjectsV2Command({ Bucket, Prefix, ContinuationToken: token }),
        );
        r.Contents?.forEach((o) => o.Key && keys.push(o.Key));
        token = r.IsTruncated ? r.NextContinuationToken : undefined;
      } while (token);
      return keys;
    },
    async abortUpload(Key, UploadId) {
      await s3
        .send(new AbortMultipartUploadCommand({ Bucket, Key, UploadId }))
        .catch(() => undefined);
    },
  };
}
