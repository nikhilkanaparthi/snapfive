import { Inject, Injectable } from '@nestjs/common';
import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { ENV, type Env } from '../config/env';

export interface TokenVerifier {
  verify(idToken: string): Promise<DecodedIdToken>;
}

@Injectable()
export class FirebaseService implements TokenVerifier {
  private readonly app: App;

  constructor(@Inject(ENV) env: Env) {
    // Locally FIREBASE_AUTH_EMULATOR_HOST makes the Admin SDK talk to the emulator.
    this.app =
      getApps()[0] ??
      initializeApp({
        projectId: env.FIREBASE_PROJECT_ID,
        ...(env.FIREBASE_SERVICE_ACCOUNT_JSON
          ? { credential: cert(JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON)) }
          : {}),
      });
  }

  /** checkRevoked=true: disabled accounts / revoked sessions are rejected. */
  verify(idToken: string) {
    return getAuth(this.app).verifyIdToken(idToken, true);
  }
}
