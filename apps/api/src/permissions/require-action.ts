import { CanActivate, ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Action } from '@snap5/shared';
import type { Session } from '../auth/session';
import { PermissionService } from './permission.service';

const REQUIRED_ACTION = 'snap5:requiredAction';

/** Route decorator: `@RequireAction('photo.upload')` on routes with `:eventId`. */
export const RequireAction = (action: Action) => SetMetadata(REQUIRED_ACTION, action);

@Injectable()
export class ActionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly permissions: PermissionService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const action = this.reflector.getAllAndOverride<Action | undefined>(REQUIRED_ACTION, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (!action) return true;
    const req = ctx.switchToHttp().getRequest();
    const session = req.session as Session | undefined;
    // eventId from the URL is only a lookup key; access is verified against the session.
    req.eventAccess = await this.permissions.assert(
      session!.userId,
      String(req.params.eventId),
      action,
    );
    return true;
  }
}
