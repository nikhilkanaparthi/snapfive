import { randomBytes } from 'node:crypto';
import type { DecodedIdToken } from 'firebase-admin/auth';

export interface FakeClaims {
  uid: string;
  phone?: string;
  email?: string;
  emailVerified?: boolean;
  name?: string;
  /** seconds ago the user signed in (default 0 = just now) */
  signedInAgo?: number;
  provider?: string;
}

/** Stands in for Firebase token verification in API tests. */
export class FakeFirebase {
  private tokens = new Map<string, DecodedIdToken>();

  issue(c: FakeClaims): string {
    const token = randomBytes(30).toString('base64url');
    const now = Math.floor(Date.now() / 1000);
    this.tokens.set(token, {
      uid: c.uid,
      phone_number: c.phone,
      email: c.email,
      email_verified: c.emailVerified ?? Boolean(c.email),
      name: c.name,
      auth_time: now - (c.signedInAgo ?? 0),
      firebase: {
        sign_in_provider: c.provider ?? (c.phone ? 'phone' : 'google.com'),
        identities: {},
      },
    } as unknown as DecodedIdToken);
    return token;
  }

  async verify(token: string): Promise<DecodedIdToken> {
    const d = this.tokens.get(token);
    if (!d) throw new Error('invalid token');
    return d;
  }
}
