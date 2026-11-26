import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { FirebaseService, type TokenVerifier } from './firebase.service';
import { IS_PUBLIC, type Session } from './session';
import { UsersService, type VerifiedIdentity } from './users.service';

/** CLAUDE.md rule 6: Google + phone OTP only, enforced server-side too. */
export const ALLOWED_PROVIDERS = new Set(['google.com', 'phone']);

export interface UserResolver {
  resolve(t: VerifiedIdentity): Promise<string>;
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
    @Inject(UsersService) private readonly users: UserResolver,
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
      token = await this.verifier.verify(match[1]!);
    } catch {
      throw new UnauthorizedException(); // never echo verification details
    }

    if (!ALLOWED_PROVIDERS.has(token.firebase?.sign_in_provider ?? ''))
      throw new UnauthorizedException();

    const userId = await this.users.resolve({
      uid: token.uid,
      // Only trust an email the provider has verified: invites bind to it.
      email: token.email_verified ? token.email : undefined,
      phone: token.phone_number,
      name: typeof token.name === 'string' ? token.name.slice(0, 120) : undefined,
    });
    const session: Session = {
      userId,
      firebaseUid: token.uid,
      authTime: token.auth_time,
      provider: token.firebase.sign_in_provider,
    };
    req.session = session;
    return true;
  }
}
