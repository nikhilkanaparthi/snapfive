import { z } from 'zod';

/** Fail fast on boot if configuration is missing or unsafe. */
const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    /**
     * 'staging' = a real server for testing: every security check stays on, but
     * payments use the simulator and invite messages go to the outbox, so
     * Razorpay/GSTIN aren't required yet.
     */
    DEPLOY_ENV: z.enum(['production', 'staging']).default('production'),
    API_PORT: z.coerce.number().int().default(4000),
    WEB_ORIGIN: z.string().url(),
    /** postgres://… in prod; `pglite:<dir>` or `pglite:memory` for local dev/tests only. */
    DATABASE_URL: z
      .string()
      .refine(
        (v) => /^postgres(ql)?:\/\/.+/.test(v) || /^pglite:.+/.test(v),
        'Invalid DATABASE_URL',
      ),
    FIREBASE_PROJECT_ID: z.string().min(1),
    FIREBASE_AUTH_EMULATOR_HOST: z.string().optional(),
    FIREBASE_SERVICE_ACCOUNT_JSON: z.string().optional(),
    SIGNED_URL_TTL_SECONDS: z.coerce.number().int().min(300).max(900).default(600),
    // Object storage (Cloudflare R2 in prod; MinIO locally). Bucket must be private.
    S3_ENDPOINT: z.string().url().optional(),
    S3_REGION: z.string().default('auto'),
    S3_BUCKET: z.string().min(3).optional(),
    S3_ACCESS_KEY_ID: z.string().optional(),
    S3_SECRET_ACCESS_KEY: z.string().optional(),
    REDIS_URL: z.string().url().optional(),
    /**
     * Private beta: comma-separated phones/emails allowed to CREATE workspaces.
     * Empty = open sign-up. Invited guests/hosts can always join their events.
     */
    BETA_ALLOWLIST: z.string().optional(),
    /** Requests per minute per client IP (route-specific limits still apply). */
    RATE_LIMIT_PER_MIN: z.coerce.number().int().min(10).default(120),
    /** Behind Cloudflare/a load balancer: number of proxy hops to trust for the client IP. */
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
    // Razorpay (test keys locally; without keys, a dev-only payment simulator is used).
    RAZORPAY_KEY_ID: z.string().optional(),
    RAZORPAY_KEY_SECRET: z.string().optional(),
    RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
    // Seller details printed on GST invoices. PLACEHOLDERS until registered.
    SELLER_NAME: z.string().default('Snapbase Technologies Pvt Ltd'),
    SELLER_GSTIN: z.string().optional(),
    SELLER_STATE_CODE: z
      .string()
      .regex(/^\d{2}$/)
      .default('29'),
    SELLER_ADDRESS: z.string().default('Bengaluru, Karnataka'),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production') {
      if (env.FIREBASE_AUTH_EMULATOR_HOST)
        ctx.addIssue({ code: 'custom', message: 'Auth emulator must not be used in production' });
      if (!env.FIREBASE_SERVICE_ACCOUNT_JSON)
        ctx.addIssue({
          code: 'custom',
          message: 'FIREBASE_SERVICE_ACCOUNT_JSON required in production',
        });
      const required = [
        'S3_ENDPOINT',
        'S3_BUCKET',
        'S3_ACCESS_KEY_ID',
        'S3_SECRET_ACCESS_KEY',
        'REDIS_URL',
      ] as const;
      // Real payments need Razorpay + a GSTIN for invoices. Staging test servers
      // use the payment simulator instead, so these are only required in production.
      const billing = [
        'RAZORPAY_KEY_ID',
        'RAZORPAY_KEY_SECRET',
        'RAZORPAY_WEBHOOK_SECRET',
        'SELLER_GSTIN',
      ] as const;
      for (const k of env.DEPLOY_ENV === 'staging' ? required : [...required, ...billing])
        if (!env[k]) ctx.addIssue({ code: 'custom', message: `${k} is required in production` });
      if (env.DATABASE_URL.startsWith('pglite:'))
        ctx.addIssue({ code: 'custom', message: 'Embedded database is for local dev only' });
      if (/snap5_owner|postgres:\/\/postgres/.test(env.DATABASE_URL))
        ctx.addIssue({ code: 'custom', message: 'API must connect as the RLS-enforced app role' });
    }
  });

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    // Never print values (may contain secrets) — only which keys are wrong.
    const issues = parsed.error.issues.map((i) => `${i.path.join('.') || 'env'}: ${i.message}`);
    throw new Error(`Invalid environment:\n  ${issues.join('\n  ')}`);
  }
  return parsed.data;
}

export const ENV = Symbol('ENV');
