/** Run the daily lifecycle job once, now (ops / local testing): pnpm --filter @snap5/worker lifecycle:once */
import { createDb } from '@snap5/db';
import { loadWorkerEnv } from './env';
import { runLifecycle } from './jobs/lifecycle.job';
import { deliver } from './notify';
import { s3Store } from './storage';

async function main() {
  const env = loadWorkerEnv();
  const { db, close } = createDb(env.WORKER_DATABASE_URL, { max: 2 });
  const report = await runLifecycle(db, s3Store(env), async (j) => {
    await deliver(j, {
      production: env.NODE_ENV === 'production' && env.DEPLOY_ENV !== 'staging',
      outboxFile: env.OUTBOX_FILE,
      msg91AuthKey: env.MSG91_AUTH_KEY,
      sesFrom: env.SES_FROM_EMAIL,
    });
  });
  console.log(JSON.stringify(report, null, 2));
  await close();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
