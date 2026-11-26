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
  verify: vi.fn(
    async () =>
      ({
        uid: 'fb-1',
        email: 'a@b.co',
        email_verified: true,
        auth_time: 1_800_000_000,
        firebase: { sign_in_provider: 'google.com' },
      }) as never,
  ),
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
      authTime: 1_800_000_000,
      provider: 'google.com',
    });
    expect(resolver.resolve).toHaveBeenCalledWith(
      expect.objectContaining({ uid: 'fb-1', email: 'a@b.co' }),
    );
  });

  it('rejects sign-in methods other than Google and phone', async () => {
    const { reflector, ctx } = ctxFor({ authorization: `Bearer ${TOKEN}` });
    const pw = {
      verify: vi.fn(
        async () =>
          ({ uid: 'fb-3', auth_time: 1, firebase: { sign_in_provider: 'password' } }) as never,
      ),
    };
    await expect(new AuthGuard(reflector, pw, resolver).canActivate(ctx)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('drops unverified emails before they can bind to invites', async () => {
    const { reflector, ctx } = ctxFor({ authorization: `Bearer ${TOKEN}` });
    const unverified = {
      verify: vi.fn(
        async () =>
          ({
            uid: 'fb-2',
            email: 'x@y.in',
            email_verified: false,
            auth_time: 1,
            firebase: { sign_in_provider: 'google.com' },
          }) as never,
      ),
    };
    const r = { resolve: vi.fn(async () => '00000000-0000-4000-8000-000000000002') };
    await new AuthGuard(reflector, unverified, r).canActivate(ctx);
    expect(r.resolve).toHaveBeenCalledWith(expect.objectContaining({ email: undefined }));
  });

  it('allows @Public routes without a token', async () => {
    const { reflector, ctx } = ctxFor({}, true);
    await expect(new AuthGuard(reflector, goodVerifier, resolver).canActivate(ctx)).resolves.toBe(
      true,
    );
  });
});
