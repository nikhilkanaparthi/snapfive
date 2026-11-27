import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  /** 'staging' test servers write invite messages to the outbox instead of failing. */
  DEPLOY_ENV: z.enum(['production', 'staging']).default('production'),
  REDIS_URL: z.string().url(),
  /** Least-privilege worker role (snap5_worker), never the owner or app role. */
  WORKER_DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//),
  S3_ENDPOINT: z.string().url(),
  S3_REGION: z.string().default('auto'),
  S3_BUCKET: z.string().min(3),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(3),
  // Notifications (all optional locally; dev falls back to the outbox file).
  MSG91_AUTH_KEY: z.string().optional(),
  MSG91_SMS_TEMPLATE_ID: z.string().optional(),
  MSG91_WHATSAPP_NUMBER: z.string().optional(),
  MSG91_WHATSAPP_TEMPLATE: z.string().optional(),
  SES_FROM_EMAIL: z.string().email().optional(),
  SES_REGION: z.string().optional(),
  OUTBOX_FILE: z.string().default('../../.data/outbox.log'),
  ZIP_PART_BYTES: z.coerce
    .number()
    .int()
    .positive()
    .default(2 * 1024 * 1024 * 1024),
});
export type WorkerEnv = z.infer<typeof schema>;

export function loadWorkerEnv(src: NodeJS.ProcessEnv = process.env): WorkerEnv {
  const r = schema.safeParse(src);
  if (!r.success) {
    throw new Error(
      `Invalid worker environment:\n  ${r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n  ')}`,
    );
  }
  return r.data;
}
