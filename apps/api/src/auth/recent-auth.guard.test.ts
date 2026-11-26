import 'reflect-metadata';
import { UnauthorizedException } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import { RecentAuthGuard } from './recent-auth.guard';

const NOW = 1_800_000_000_000;
const ctx = (authTime: number | null) =>
  ({
    getHandler: () => null,
    getClass: () => null,
    switchToHttp: () => ({
      getRequest: () => ({
        session: authTime === null ? undefined : { authTime, provider: 'phone' },
      }),
    }),
  }) as never;
const guard = (required: boolean) => {
  const g = new RecentAuthGuard({ getAllAndOverride: () => required } as unknown as Reflector);
  g.now = () => NOW;
  return g;
};

describe('RecentAuthGuard', () => {
  it('ignores routes without @RequireRecentAuth', () => {
    expect(guard(false).canActivate(ctx(0))).toBe(true);
  });
  it('allows a sign-in within 5 minutes', () => {
    expect(guard(true).canActivate(ctx(NOW / 1000 - 299))).toBe(true);
  });
  it('rejects older sign-ins, missing sessions and far-future auth_time', () => {
    for (const t of [NOW / 1000 - 301, null, NOW / 1000 + 3600]) {
      expect(() => guard(true).canActivate(ctx(t))).toThrow(UnauthorizedException);
    }
  });
});
