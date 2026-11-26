import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';

export interface Session {
  userId: string; // our users.id (uuid)
  firebaseUid: string;
  /** When the user last actually signed in / re-verified (unix seconds, from the token). */
  authTime: number;
  /** 'google.com' | 'phone' | … — decides how the client re-verifies. */
  provider: string;
}

export const IS_PUBLIC = 'snap5:isPublic';
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Step-up: the route requires a sign-in within STEP_UP_MAX_AGE_SECONDS. */
export const RECENT_AUTH = 'snap5:recentAuth';
export const RequireRecentAuth = () => SetMetadata(RECENT_AUTH, true);

export const CurrentSession = createParamDecorator((_: unknown, ctx: ExecutionContext): Session => {
  return ctx.switchToHttp().getRequest().session as Session;
});
