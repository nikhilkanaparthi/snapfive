import { APP_NAME } from '@snap5/shared';
import { Worker, type Job } from 'bullmq';
import IORedis from 'ioredis';
import { QUEUES, type ImageProcessJob } from './queues';

const url = process.env.REDIS_URL;
if (!url) throw new Error('REDIS_URL is required');
const connection = new IORedis(url, { maxRetriesPerRequest: null });

const workers = [
  new Worker<ImageProcessJob>(
    QUEUES.imageProcess,
    async (job: Job<ImageProcessJob>) => {
      // Sprint 3: validate magic bytes, strip EXIF/GPS, write thumb/web variants.
      console.log(`[image] received photo ${job.data.photoId}`);
    },
    { connection, concurrency: 4 },
  ),
];

for (const w of workers)
  w.on('failed', (job, err) => console.error(`[${w.name}] job ${job?.id} failed`, err.message));
console.log(`${APP_NAME} worker started: ${workers.map((w) => w.name).join(', ')}`);

async function shutdown() {
  await Promise.all(workers.map((w) => w.close()));
  await connection.quit();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
