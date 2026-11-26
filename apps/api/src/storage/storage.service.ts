import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  S3Client,
  UploadPartCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ENV, type Env } from '../config/env';

export type Variant = 'original' | 'web' | 'thumb' | 'zip' | 'decor';

/** Object keys are random UUIDs under the tenant prefix (security rule #1). */
export function objectKey(
  workspaceId: string,
  eventId: string,
  variant: Variant,
  key: string,
  ext = '',
) {
  return `tenants/${workspaceId}/events/${eventId}/${variant}/${key}${ext}`;
}

export interface ObjectStorage {
  createMultipart(key: string, contentType: string): Promise<string>;
  signPart(key: string, uploadId: string, partNumber: number): Promise<string>;
  completeMultipart(
    key: string,
    uploadId: string,
    parts: { PartNumber: number; ETag: string }[],
  ): Promise<void>;
  abortMultipart(key: string, uploadId: string): Promise<void>;
  head(key: string): Promise<{ size: number; contentType?: string } | null>;
  signGet(key: string, opts?: { downloadName?: string; ttlSeconds?: number }): Promise<string>;
  deleteMany(keys: string[]): Promise<void>;
}

/**
 * The only component that talks to R2/MinIO. Photo bytes never pass through
 * the API: clients upload/download directly with short-lived signed URLs that
 * are minted only after a permission check (security rule #2).
 */
@Injectable()
export class StorageService implements ObjectStorage {
  private readonly s3: S3Client | null;
  private readonly bucket: string;
  private readonly ttl: number;

  constructor(@Inject(ENV) env: Env) {
    this.bucket = env.S3_BUCKET ?? '';
    this.ttl = env.SIGNED_URL_TTL_SECONDS;
    this.s3 =
      env.S3_ENDPOINT && env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
        ? new S3Client({
            endpoint: env.S3_ENDPOINT,
            region: env.S3_REGION,
            forcePathStyle: true,
            credentials: {
              accessKeyId: env.S3_ACCESS_KEY_ID,
              secretAccessKey: env.S3_SECRET_ACCESS_KEY,
            },
          })
        : null;
  }

  private client(): S3Client {
    if (!this.s3) throw new ServiceUnavailableException('Storage is not configured');
    return this.s3;
  }

  async createMultipart(key: string, contentType: string) {
    const r = await this.client().send(
      new CreateMultipartUploadCommand({ Bucket: this.bucket, Key: key, ContentType: contentType }),
    );
    return r.UploadId!;
  }

  signPart(key: string, uploadId: string, partNumber: number) {
    return getSignedUrl(
      this.client(),
      new UploadPartCommand({
        Bucket: this.bucket,
        Key: key,
        UploadId: uploadId,
        PartNumber: partNumber,
      }),
      { expiresIn: this.ttl },
    );
  }

  async completeMultipart(
    key: string,
    uploadId: string,
    parts: { PartNumber: number; ETag: string }[],
  ) {
    await this.client().send(
      new CompleteMultipartUploadCommand({
        Bucket: this.bucket,
        Key: key,
        UploadId: uploadId,
        MultipartUpload: { Parts: [...parts].sort((a, b) => a.PartNumber - b.PartNumber) },
      }),
    );
  }

  async abortMultipart(key: string, uploadId: string) {
    await this.client()
      .send(new AbortMultipartUploadCommand({ Bucket: this.bucket, Key: key, UploadId: uploadId }))
      .catch(() => undefined);
  }

  async head(key: string) {
    try {
      const r = await this.client().send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return { size: r.ContentLength ?? 0, contentType: r.ContentType };
    } catch {
      return null;
    }
  }

  signGet(key: string, opts: { downloadName?: string; ttlSeconds?: number } = {}) {
    return getSignedUrl(
      this.client(),
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ...(opts.downloadName
          ? {
              ResponseContentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(opts.downloadName)}`,
            }
          : {}),
      }),
      { expiresIn: Math.min(opts.ttlSeconds ?? this.ttl, this.ttl) },
    );
  }

  async deleteMany(keys: string[]) {
    for (let i = 0; i < keys.length; i += 1000) {
      const chunk = keys.slice(i, i + 1000);
      if (!chunk.length) continue;
      await this.client().send(
        new DeleteObjectsCommand({
          Bucket: this.bucket,
          Delete: { Objects: chunk.map((Key) => ({ Key })), Quiet: true },
        }),
      );
    }
  }
}
