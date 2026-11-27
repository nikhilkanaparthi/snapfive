import path from 'node:path';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

// One .env at the repo root for every app (local dev). In deployments the
// variables come from the platform's environment instead.
try {
  process.loadEnvFile('../../.env');
} catch {
  /* no root .env — fine in CI/production */
}
const publicEnv = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => k.startsWith('NEXT_PUBLIC_')),
) as Record<string, string>;

const dev = process.env.NODE_ENV !== 'production';
const origin = (u?: string) => {
  try {
    return u ? new URL(u).origin : '';
  } catch {
    return '';
  }
};
const api = origin(process.env.NEXT_PUBLIC_API_URL);
// Signed photo/décor URLs point at the storage endpoint (R2 in prod, MinIO locally).
const storage = origin(process.env.NEXT_PUBLIC_STORAGE_ORIGIN ?? process.env.S3_ENDPOINT);
const authEmulator = origin(process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR);
const authDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
  ? `https://${process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN}`
  : '';

/**
 * Content-Security-Policy. connect-src/img-src/media-src are locked to our
 * API, our storage and the auth/payment providers, so injected code has
 * nowhere to send data. Scripts: our own + Firebase/reCAPTCHA + Razorpay.
 * TODO(phase-3): move script-src to per-request nonces + 'strict-dynamic'.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''} https://checkout.razorpay.com https://www.google.com https://www.gstatic.com https://apis.google.com`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${storage}`,
  `media-src 'self' blob: ${storage}`,
  "font-src 'self' data:",
  `connect-src 'self' ${api} ${storage} ${authEmulator} https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.googleapis.com https://api.razorpay.com https://lumberjack.razorpay.com`,
  // Firebase sign-in uses a hidden iframe on the auth domain (or the emulator locally).
  `frame-src ${authDomain} ${authEmulator} https://api.razorpay.com https://checkout.razorpay.com https://www.google.com https://recaptcha.google.com`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(dev ? [] : ['upgrade-insecure-requests']),
]
  .map((d) => d.replace(/\s+/g, ' ').trim())
  .join('; ');

const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  {
    key: 'Permissions-Policy',
    value:
      'camera=(), microphone=(), geolocation=(), payment=(self "https://checkout.razorpay.com")',
  },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
  { key: 'Content-Security-Policy', value: csp },
];

const config: NextConfig = {
  reactStrictMode: true,
  // Docker images ship Next's self-contained server (traces deps from the repo root).
  ...(process.env.NEXT_OUTPUT_STANDALONE === '1'
    ? { output: 'standalone' as const, outputFileTracingRoot: path.join(__dirname, '../../') }
    : {}),
  // Lets a verification build run alongside `next dev` without clobbering its cache.
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
  poweredByHeader: false,
  eslint: { ignoreDuringBuilds: true }, // linted from the repo root in CI
  transpilePackages: ['@snap5/shared'],
  env: publicEnv,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default withNextIntl(config);
