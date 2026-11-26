import { z } from 'zod';

/** Fail fast on boot if configuration is missing or unsafe. */
const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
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
