import { describe, expect, it } from 'vitest';
import { loadEnv } from './env';

const base = {
  WEB_ORIGIN: 'http://localhost:3000',
  DATABASE_URL: 'postgres://snap5_app:x@db:5432/snap5',
  FIREBASE_PROJECT_ID: 'p',
};

describe('loadEnv', () => {
  it('accepts a valid dev env', () => expect(loadEnv(base).API_PORT).toBe(4000));
  it('rejects signed URL TTL outside 5–15 min', () =>
    expect(() => loadEnv({ ...base, SIGNED_URL_TTL_SECONDS: '3600' })).toThrow());
  it('production refuses emulator, missing creds, and owner DB role', () => {
    const prod = {
      ...base,
      NODE_ENV: 'production',
      FIREBASE_SERVICE_ACCOUNT_JSON: '{}',
      S3_ENDPOINT: 'https://acc.r2.cloudflarestorage.com',
      S3_BUCKET: 'snap5-prod',
      S3_ACCESS_KEY_ID: 'k',
      S3_SECRET_ACCESS_KEY: 's',
      REDIS_URL: 'redis://redis:6379',
      RAZORPAY_KEY_ID: 'rzp_live_x',
      RAZORPAY_KEY_SECRET: 's',
      RAZORPAY_WEBHOOK_SECRET: 'w',
      SELLER_GSTIN: '29AAAAA0000A1Z5',
    };
    expect(() => loadEnv(prod)).not.toThrow();
    expect(() => loadEnv({ ...prod, FIREBASE_AUTH_EMULATOR_HOST: 'x:1' })).toThrow(/emulator/);
    expect(() => loadEnv({ ...prod, FIREBASE_SERVICE_ACCOUNT_JSON: undefined })).toThrow();
    expect(() => loadEnv({ ...prod, DATABASE_URL: 'postgres://snap5_owner:x@db/snap5' })).toThrow(
      /app role/,
    );
  });
  it('does not leak secret values in errors', () => {
    try {
      loadEnv({ ...base, DATABASE_URL: 'not-a-url-supersecret' });
    } catch (e) {
      expect(String(e)).not.toContain('supersecret');
    }
  });
});
