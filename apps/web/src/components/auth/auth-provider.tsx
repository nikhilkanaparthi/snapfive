'use client';

import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithPhoneNumber,
  reauthenticateWithPopup,
  signOut as fbSignOut,
  type User,
} from 'firebase/auth';
import { Loader2, ShieldCheck, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { api, setStepUpHandler, type Me } from '@/lib/api';
import { firebaseAuth } from '@/lib/firebase';
import { friendlyAuthError, PhoneOtp } from './phone-otp';

interface AuthState {
  user: User | null;
  loading: boolean;
  signOut: () => Promise<void>;
}
const AuthContext = createContext<AuthState>({
  user: null,
  loading: true,
  signOut: async () => {},
});
export const useAuth = () => useContext(AuthContext);

/** The signed-in user's profile + workspaces from the API. */
export function useMe() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['me', user?.uid],
    queryFn: () => api<Me>('/me'),
    enabled: Boolean(user),
  });
}

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <AuthProvider client={client}>{children}</AuthProvider>
    </QueryClientProvider>
  );
}

type Pending = { provider?: string; resolve: () => void; reject: (e: Error) => void };

function AuthProvider({ children, client }: { children: ReactNode; client: QueryClient }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [stepUp, setStepUp] = useState<Pending | null>(null);
  const pending = useRef<Pending | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(firebaseAuth(), (u) => {
      setUser(u);
      setLoading(false);
      if (!u) client.clear(); // never show one user's cached data to the next
    });
    setStepUpHandler(
      (provider) =>
        new Promise<void>((resolve, reject) => {
          const p = { provider, resolve, reject };
          pending.current = p;
          setStepUp(p);
        }),
    );
    return () => {
      unsub();
      setStepUpHandler(null);
    };
  }, [client]);

  const close = (ok: boolean) => {
    const p = pending.current;
    pending.current = null;
    setStepUp(null);
    if (ok) p?.resolve();
    else p?.reject(new Error('Verification cancelled'));
  };

  return (
    <AuthContext.Provider value={{ user, loading, signOut: () => fbSignOut(firebaseAuth()) }}>
      {children}
      {stepUp && user && <StepUpDialog user={user} provider={stepUp.provider} onClose={close} />}
    </AuthContext.Provider>
  );
}

/** "Verify it's you" — fresh Google popup or phone OTP before a risky action. */
function StepUpDialog({
  user,
  provider,
  onClose,
}: {
  user: User;
  provider?: string;
  onClose: (ok: boolean) => void;
}) {
  const t = useTranslations('auth');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const usePhone = provider === 'phone' && Boolean(user.phoneNumber);

  async function google() {
    setBusy(true);
    setError(null);
    try {
      await reauthenticateWithPopup(user, new GoogleAuthProvider());
      onClose(true);
    } catch (e) {
      setError(friendlyAuthError(e, t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal
      className="fixed inset-0 z-[60] grid place-items-center bg-ink/60 p-4 backdrop-blur-sm [animation:fade-up_.2s_ease-out]"
    >
      <div className="w-full max-w-sm rounded-3xl bg-ivory p-7 shadow-lift">
        <div className="flex items-start justify-between">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-gold-light to-gold-dark text-ink">
            <ShieldCheck className="h-6 w-6" />
          </span>
          <button
            onClick={() => onClose(false)}
            aria-label={t('cancel')}
            className="grid h-9 w-9 place-items-center rounded-full hover:bg-ink/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <h2 className="mt-5 font-display text-2xl">{t('stepUpTitle')}</h2>
        <p className="mt-2 text-sm text-ink/60">{t('stepUpBody')}</p>
        <div className="mt-6">
          {usePhone ? (
            <PhoneOtp
              fixedPhone={user.phoneNumber!}
              send={(phone, verifier) => reauthenticateWithPhoneNumber(user, phone, verifier)}
              onDone={() => onClose(true)}
              submitLabel={t('verifyContinue')}
            />
          ) : (
            <Button className="w-full" onClick={google} disabled={busy}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : t('continueGoogle')}
            </Button>
          )}
          {error && (
            <p role="alert" className="mt-3 text-sm text-rose-600">
              {error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
