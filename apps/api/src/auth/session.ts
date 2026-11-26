import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';

export interface Session {
  userId: string; // our users.id (uuid)
  firebaseUid: string;
  mfa: boolean; // second factor was used for this sign-in
}

export const IS_PUBLIC = 'snap5:isPublic';
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const CurrentSession = createParamDecorator((_: unknown, ctx: ExecutionContext): Session => {
  return ctx.switchToHttp().getRequest().session as Session;
});
