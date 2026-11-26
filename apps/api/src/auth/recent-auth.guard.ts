import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { STEP_UP_MAX_AGE_SECONDS } from '@snap5/shared';
import { RECENT_AUTH, type Session } from './session';

/**
 * Step-up re-verification (CLAUDE.md rule 7). `auth_time` is signed into the
 * Firebase ID token and only moves forward when the user actually signs in or
 * re-authenticates, so the client cannot fake it.
 */
@Injectable()
export class RecentAuthGuard implements CanActivate {
  /** Overridable clock for tests. */
  now: () => number = () => Date.now();

  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<boolean>(RECENT_AUTH, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (!required) return true;
    const session = ctx.switchToHttp().getRequest().session as Session | undefined;
    const ageSeconds = session ? this.now() / 1000 - session.authTime : Infinity;
    if (!(ageSeconds >= -60 && ageSeconds <= STEP_UP_MAX_AGE_SECONDS)) {
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'recent_auth_required',
        message: 'Please verify it’s you to continue',
        provider: session?.provider,
      });
    }
    return true;
  }
}
