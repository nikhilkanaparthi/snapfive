import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../app.module';
import { FirebaseService } from '../auth/firebase.service';
import { QueueService, type JobQueue } from '../queue/queue.service';
import { QuotaService } from '../quota/quota.service';
import { StorageService, type ObjectStorage } from '../storage/storage.service';
import { FakeFirebase, type FakeClaims } from './fake-firebase';

/** In-memory object store. `nextSize` lets a test fake what the client really uploaded. */
export class FakeStorage implements ObjectStorage {
  objects = new Map<string, number>();
  uploads = new Map<string, { key: string; declared?: number }>();
  nextSize: number | null = null;
  private n = 0;
  async createMultipart(key: string) {
    const id = `up-${++this.n}`;
    this.uploads.set(id, { key });
    return id;
  }
  async signPart(key: string, uploadId: string, part: number) {
    return `https://storage.test/${key}?uploadId=${uploadId}&partNumber=${part}&X-Amz-Expires=600`;
  }
  async completeMultipart(key: string, uploadId: string, parts: { PartNumber: number }[]) {
    if (this.uploads.get(uploadId)?.key !== key) throw new Error('NoSuchUpload');
    this.objects.set(key, this.nextSize ?? parts.length * 1000);
    this.nextSize = null;
  }
  async abortMultipart(_key: string, uploadId: string) {
    this.uploads.delete(uploadId);
  }
  async head(key: string) {
    const size = this.objects.get(key);
    return size === undefined ? null : { size };
  }
  async signGet(key: string, opts: { downloadName?: string } = {}) {
    return `https://storage.test/${key}?sig=1${opts.downloadName ? '&dl=1' : ''}`;
  }
  async deleteMany(keys: string[]) {
    keys.forEach((k) => this.objects.delete(k));
  }
}

export class FakeQueue implements JobQueue {
  jobs: { queue: string; name: string; data: object }[] = [];
  async add(queue: string, name: string, data: object) {
    this.jobs.push({ queue, name, data });
  }
}

export class TestQuota extends QuotaService {
  limit = 1_000_000;
  override async limitBytes() {
    return this.limit;
  }
}

export async function createTestApp() {
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_URL: 'pglite:memory',
    WEB_ORIGIN: 'http://localhost:3000',
    FIREBASE_PROJECT_ID: 'demo-snap5',
  });
  const fb = new FakeFirebase();
  const storage = new FakeStorage();
  const queue = new FakeQueue();
  const quota = new TestQuota();
  const mod = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(FirebaseService)
    .useValue(fb)
    .overrideProvider(StorageService)
    .useValue(storage)
    .overrideProvider(QueueService)
    .useValue(queue)
    .overrideProvider(QuotaService)
    .useValue(quota)
    .compile();
  const app: INestApplication = mod.createNestApplication({ rawBody: true });
  await app.init();
  const http = () => request(app.getHttpServer());
  /** Authorization header for a person (fresh sign-in unless signedInAgo set). */
  const as = (c: FakeClaims) => ({ Authorization: `Bearer ${fb.issue(c)}` });
  return { app, fb, storage, queue, quota, http, as };
}
export type TestApp = Awaited<ReturnType<typeof createTestApp>>;
