'use client';

import { getApp, getApps, initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
};
const emulator = process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR;

let auth: Auth | null = null;

/** Browser-only Firebase Auth instance (emulator in local dev). */
export function firebaseAuth(): Auth {
  if (auth) return auth;
  const app = getApps().length ? getApp() : initializeApp(config);
  auth = getAuth(app);
  if (emulator) {
    connectAuthEmulator(auth, emulator, { disableWarnings: true });
    // The emulator has no real reCAPTCHA; never enabled against real Firebase.
    auth.settings.appVerificationDisabledForTesting = true;
  }
  return auth;
}

export const usingEmulator = Boolean(emulator);
