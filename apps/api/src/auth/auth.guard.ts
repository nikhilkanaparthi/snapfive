import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { sql } from 'drizzle-orm';
import { DbService } from '../db/db.module';
import { FirebaseService, type TokenVerifier } from './firebase.service';
import { IS_PUBLIC, type Session } from './session';

export interface UserResolver {
  resolve(t: { uid: string; email?: string; phone?: string; name?: string }): Promise<string>;
}

/**
 * Global guard: every route requires a verified Firebase ID token unless
 * marked @Public(). The session is built ONLY from the verified token.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(FirebaseService) private readonly verifier: TokenVerifier,
    @Inject(DbService) private readonly users: UserResolver | DbService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (isPublic) return true;

    const req = ctx.switchToHttp().getRequest();
    const header: unknown = req.headers?.authorization;
    const match =
      typeof header === 'string' ? /^Bearer ([A-Za-z0-9._-]{20,4096})$/.exec(header) : null;
    if (!match) throw new UnauthorizedException();

    let token;
    try {
      token = await this.verifier.verify(match[1]);
    } catch {
      throw new UnauthorizedException(); // never echo verification details
    }

    const userId = await this.resolveUser({
      uid: token.uid,
      email: token.email,
      phone: token.phone_number,
      name: token.name as string | undefined,
    });
    const session: Session = {
      userId,
      firebaseUid: token.uid,
      mfa: Boolean(token.firebase?.sign_in_second_factor),
    };
    req.session = session;
    return true;
  }

  private async resolveUser(t: { uid: string; email?: string; phone?: string; name?: string }) {
    if ('resolve' in this.users) return this.users.resolve(t);
    const rows = await this.users.db.execute<{ id: string }>(
      sql`select app.resolve_user(${t.uid}, ${t.email ?? null}, ${t.phone ?? null}, ${t.name ?? null}) as id`,
    );
    return rows[0]!.id;
  }
}
