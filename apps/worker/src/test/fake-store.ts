import { PassThrough, Readable } from 'node:stream';
import type { Store } from '../storage';

/** In-memory object store for worker tests. */
export class FakeStore implements Store {
  objects = new Map<string, Buffer>();
  aborted: string[] = [];
  async get(key: string) {
    const b = this.objects.get(key);
    if (!b) throw new Error(`NoSuchKey ${key}`);
    return b;
  }
  async put(key: string, body: Buffer) {
    this.objects.set(key, body);
  }
  async deleteMany(keys: string[]) {
    keys.forEach((k) => this.objects.delete(k));
  }
  async getStream(key: string) {
    return Readable.from(await this.get(key));
  }
  async putStream(key: string, body: Readable) {
    const chunks: Buffer[] = [];
    const pass = body.pipe(new PassThrough());
    for await (const c of pass) chunks.push(Buffer.from(c));
    this.objects.set(key, Buffer.concat(chunks));
  }
  async listPrefix(prefix: string) {
    return [...this.objects.keys()].filter((k) => k.startsWith(prefix));
  }
  async abortUpload(_key: string, uploadId: string) {
    this.aborted.push(uploadId);
  }
}
