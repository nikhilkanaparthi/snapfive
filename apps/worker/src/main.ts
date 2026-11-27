import { createDb } from '@snap5/db';
import { APP_NAME } from '@snap5/shared';
import { Queue, Worker, type Job } from 'bullmq';
import { loadWorkerEnv } from './env';
import { markDecorFailed, runDecorJob, type DecorJobData } from './jobs/decor.job';
import { markPhotoFailed, runImageJob, type ImageJobData } from './jobs/image.job';
import { purgeTrash, runLifecycle } from './jobs/lifecycle.job';
import { runZipJob, type ZipJobData } from './jobs/zip.job';
import { deliver, type NotifyJob } from './notify';
import { QUEUES } from './queues';
import { s3Store } from './storage';

const env = loadWorkerEnv();
const { db, close } = createDb(env.WORKER_DATABASE_URL, { max: env.WORKER_CONCURRENCY * 2 });
const store = s3Store(env);
const url = new URL(env.REDIS_URL);
const connection = {
  host: url.hostname,
  port: Number(url.port || 6379),
  password: url.password || undefined,
};

const notifyCfg = {
  production: env.NODE_ENV === 'production' && env.DEPLOY_ENV !== 'staging',
  msg91AuthKey: env.MSG91_AUTH_KEY,
  msg91SmsTemplateId: env.MSG91_SMS_TEMPLATE_ID,
  msg91WhatsappNumber: env.MSG91_WHATSAPP_NUMBER,
  msg91WhatsappTemplate: env.MSG91_WHATSAPP_TEMPLATE,
  sesFrom: env.SES_FROM_EMAIL,
  sesRegion: env.SES_REGION,
  outboxFile: env.OUTBOX_FILE,
};

const lastAttempt = (job?: Job) => Boolean(job && job.attemptsMade >= (job.opts.attempts ?? 1));

const workers = [
  new Worker<ImageJobData>(QUEUES.imageProcess, (job) => runImageJob(db, store, job.data), {
    connection,
    concurrency: env.WORKER_CONCURRENCY,
  }).on('failed', (job, err) => {
    console.error(`[image] ${job?.data.photoId} failed: ${err.message}`);
    if (lastAttempt(job)) void markPhotoFailed(db, job!.data.photoId);
  }),
  new Worker<DecorJobData>(QUEUES.decorProcess, (job) => runDecorJob(db, store, job.data), {
    connection,
    concurrency: 1, // FFmpeg is CPU-heavy
  }).on('failed', (job, err) => {
    console.error(`[decor] ${job?.data.mediaId} failed: ${err.message}`);
    if (lastAttempt(job)) void markDecorFailed(db, job!.data.mediaId);
  }),
  // Invite messages. Job data holds the invite link (with its token) only in
  // transit: completed jobs are removed immediately, failed ones after a day.
  new Worker<NotifyJob>(QUEUES.notify, (job) => deliver(job.data, notifyCfg), {
    connection,
    concurrency: 5,
  }).on('failed', (job, err) =>
    console.error(`[notify] ${job?.data.channel} failed: ${err.message}`),
  ),
  new Worker<ZipJobData>(
    QUEUES.zipBuild,
    (job) => runZipJob(db, store, job.data, env.ZIP_PART_BYTES),
    {
      connection,
      concurrency: 2,
    },
  ).on('failed', (job, err) => console.error(`[zip] ${job?.data.exportId} failed: ${err.message}`)),
  new Worker(
    QUEUES.lifecycle,
    async () => {
      const report = await runLifecycle(db, store, async (j) => {
        await deliver(j, notifyCfg);
      });
      console.log('[lifecycle]', JSON.stringify(report));
      return report;
    },
    { connection, concurrency: 1 },
  ).on('failed', (_job, err) => console.error(`[lifecycle] failed: ${err.message}`)),
  // On-demand purge after an owner's "Delete forever" / "Empty trash". If it
  // fails for good, the daily lifecycle run purges the same items anyway.
  new Worker(
    QUEUES.trashPurge,
    async () => {
      const report = await purgeTrash(db, store);
      console.log('[trash-purge]', JSON.stringify(report));
      return report;
    },
    { connection, concurrency: 1 },
  ).on('failed', (_job, err) => console.error(`[trash-purge] failed: ${err.message}`)),
];

// Daily at 03:00 IST (21:30 UTC). A fixed scheduler id keeps one schedule.
const lifecycleQueue = new Queue(QUEUES.lifecycle, { connection });
void lifecycleQueue.upsertJobScheduler(
  'daily-lifecycle',
  { pattern: '30 21 * * *', tz: 'UTC' },
  { name: 'daily' },
);

console.log(`${APP_NAME} worker started: ${workers.map((w) => w.name).join(', ')}`);

async function shutdown() {
  await Promise.all(workers.map((w) => w.close()));
  await lifecycleQueue.close();
  await close();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
