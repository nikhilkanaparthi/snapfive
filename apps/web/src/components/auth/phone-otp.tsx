'use client';

import { phoneSchema } from '@snap5/shared';
import { RecaptchaVerifier, type ConfirmationResult } from 'firebase/auth';
import { ArrowRight, Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { firebaseAuth, usingEmulator } from '@/lib/firebase';
import { cn } from '@/lib/utils';

/**
 * Two-step phone OTP. `send` performs the Firebase call (sign-in or
 * re-authentication) and returns the confirmation to complete with the code.
 */
export function PhoneOtp({
  fixedPhone,
  send,
  onDone,
  submitLabel,
}: {
  fixedPhone?: string;
  send: (phone: string, verifier: RecaptchaVerifier) => Promise<ConfirmationResult>;
  onDone: () => void;
  submitLabel?: string;
}) {
  const t = useTranslations('auth');
  const [phone, setPhone] = useState(fixedPhone ?? '+91');
  const [code, setCode] = useState('');
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const verifier = useRef<RecaptchaVerifier | null>(null);
  // useId is stable between server and client render (Math.random was not).
  const containerId = `recaptcha-${useId().replace(/:/g, '')}`;

  useEffect(() => () => verifier.current?.clear(), []);

  const normalised = phone.replace(/[\s-]/g, '');
  const phoneOk = phoneSchema.safeParse(normalised).success;

  async function sendCode() {
    setError(null);
    if (!phoneOk) return setError(t('phoneInvalid'));
    setBusy(true);
    try {
      verifier.current ??= new RecaptchaVerifier(firebaseAuth(), containerId, {
        size: 'invisible',
      });
      setConfirmation(await send(normalised, verifier.current));
    } catch (e) {
      setError(friendly(e, t));
      verifier.current?.clear();
      verifier.current = null;
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!confirmation) return;
    setError(null);
    setBusy(true);
    try {
      await confirmation.confirm(code.trim());
      onDone();
    } catch (e) {
      setError(friendly(e, t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {!confirmation ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendCode();
          }}
          className="space-y-3"
        >
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            readOnly={Boolean(fixedPhone)}
            inputMode="tel"
            autoComplete="tel"
            aria-label={t('phone')}
            placeholder="+91 98765 43210"
            className={cn(
              'h-12 w-full rounded-2xl border border-ink/10 bg-white px-4 text-ink outline-none transition focus:border-gold focus:ring-4 focus:ring-gold/15',
              fixedPhone && 'bg-ink/5',
            )}
          />
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <>
                {t('sendCode')} <ArrowRight className="h-4 w-4" />
              </>
            )}
          </Button>
        </form>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void confirm();
          }}
          className="space-y-3"
        >
          <p className="text-sm text-ink/60">{t('codeSent', { phone: normalised })}</p>
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            aria-label={t('code')}
            placeholder="••••••"
            className="h-12 w-full rounded-2xl border border-ink/10 bg-white px-4 text-center font-mono text-xl tracking-[0.5em] text-ink outline-none focus:border-gold focus:ring-4 focus:ring-gold/15"
          />
          <Button type="submit" className="w-full" disabled={busy || code.length !== 6}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : (submitLabel ?? t('verify'))}
          </Button>
          <button
            type="button"
            onClick={() => {
              setConfirmation(null);
              setCode('');
            }}
            className="w-full text-sm text-ink/50 hover:text-ink"
          >
            {t('changeNumber')}
          </button>
        </form>
      )}
      {usingEmulator && confirmation && (
        <p className="text-xs text-amber-700">{t('emulatorHint')}</p>
      )}
      {error && (
        <p role="alert" className="text-sm text-rose-600">
          {error}
        </p>
      )}
      <div id={containerId} />
    </div>
  );
}

function friendly(e: unknown, t: ReturnType<typeof useTranslations>): string {
  const code = (e as { code?: string })?.code ?? '';
  if (code.includes('invalid-verification-code')) return t('errors.badCode');
  if (code.includes('too-many-requests')) return t('errors.tooMany');
  if (code.includes('code-expired')) return t('errors.expired');
  if (code.includes('popup-closed') || code.includes('cancelled')) return t('errors.cancelled');
  return t('errors.generic');
}
export { friendly as friendlyAuthError };
