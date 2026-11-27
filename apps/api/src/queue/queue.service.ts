import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import { ENV, type Env } from '../config/env';

/** Queue names shared with apps/worker. */
export const QUEUES = {
  imageProcess: 'image-process',
  decorProcess: 'decor-process',
  zipBuild: 'zip-build',
  lifecycle: 'lifecycle',
  trashPurge: 'trash-purge',
  notify: 'notify',
} as const;

export interface JobQueue {
  add(
    queue: string,
    name: string,
    data: object,
    opts?: { jobId?: string; delay?: number },
  ): Promise<void>;
}

@Injectable()
export class QueueService implements JobQueue, OnModuleDestroy {
  private readonly log = new Logger('Queue');
  private readonly queues = new Map<string, Queue>();

  constructor(@Inject(ENV) private readonly env: Env) {}

  async add(
    queue: string,
    name: string,
    data: object,
    opts: { jobId?: string; delay?: number } = {},
  ) {
    if (!this.env.REDIS_URL) {
      this.log.warn(`REDIS_URL not set; dropping job ${queue}/${name}`);
      return;
    }
    let q = this.queues.get(queue);
    if (!q) {
      const url = new URL(this.env.REDIS_URL);
      q = new Queue(queue, {
        connection: {
          host: url.hostname,
          port: Number(url.port || 6379),
          password: url.password || undefined,
        },
        defaultJobOptions: {
          attempts: 3,
          backoff: { type: 'exponential', delay: 5000 },
          removeOnComplete: 1000,
          removeOnFail: 5000,
        },
      });
      this.queues.set(queue, q);
    }
    // Notify jobs carry an invite link (with its token): never keep them around.
    const sensitive =
      queue === QUEUES.notify ? { removeOnComplete: true, removeOnFail: { age: 86_400 } } : {};
    await q.add(name, data, { ...opts, ...sensitive });
  }

  async onModuleDestroy() {
    await Promise.all([...this.queues.values()].map((q) => q.close()));
  }
}
