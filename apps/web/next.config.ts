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

const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(self)' },
  // Tightened with nonces once auth/payments land; this already blocks framing & plugins.
  {
    key: 'Content-Security-Policy',
    value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
  },
];

const config: NextConfig = {
  reactStrictMode: true,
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
