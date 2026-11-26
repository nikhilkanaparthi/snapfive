import 'reflect-metadata';
import { UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import { AuthGuard } from './auth.guard';

const ctxFor = (headers: Record<string, string | undefined>, isPublic = false) => {
  const req: Record<string, unknown> = { headers };
  const reflector = { getAllAndOverride: () => isPublic } as unknown as Reflector;
  const ctx = {
    getHandler: () => null,
    getClass: () => null,
    switchToHttp: () => ({ getRequest: () => req }),
  } as never;
  return { req, reflector, ctx };
};
const TOKEN = 'a'.repeat(40);
const goodVerifier = {
  verify: vi.fn(async () => ({ uid: 'fb-1', email: 'a@b.co', firebase: {} }) as never),
};
const resolver = { resolve: vi.fn(async () => '00000000-0000-4000-8000-000000000001') };

describe('AuthGuard', () => {
  it('rejects missing or malformed Authorization headers', async () => {
    for (const h of [
      {} as Record<string, string>,
      { authorization: 'Basic xyz' },
      { authorization: 'Bearer short' },
    ]) {
      const { reflector, ctx } = ctxFor(h);
      await expect(
        new AuthGuard(reflector, goodVerifier, resolver).canActivate(ctx),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    }
  });

  it('rejects tokens that fail verification', async () => {
    const { reflector, ctx } = ctxFor({ authorization: `Bearer ${TOKEN}` });
    const bad = { verify: vi.fn(async () => Promise.reject(new Error('expired'))) };
    await expect(new AuthGuard(reflector, bad, resolver).canActivate(ctx)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('builds the session only from the verified token', async () => {
    const { req, reflector, ctx } = ctxFor({
      authorization: `Bearer ${TOKEN}`,
      'x-user-id': 'attacker',
    });
    await expect(new AuthGuard(reflector, goodVerifier, resolver).canActivate(ctx)).resolves.toBe(
      true,
    );
    expect(req.session).toEqual({
      userId: '00000000-0000-4000-8000-000000000001',
      firebaseUid: 'fb-1',
      mfa: false,
    });
  });

  it('allows @Public routes without a token', async () => {
    const { reflector, ctx } = ctxFor({}, true);
    await expect(new AuthGuard(reflector, goodVerifier, resolver).canActivate(ctx)).resolves.toBe(
      true,
    );
  });
});
