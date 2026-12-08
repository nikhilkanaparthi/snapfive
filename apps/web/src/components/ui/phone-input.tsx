'use client';

import { normalizeMobile } from '@snap5/shared';
import {
  AsYouType,
  getCountries,
  getCountryCallingCode,
  getExampleNumber,
  parsePhoneNumberFromString,
  type CountryCode,
} from 'libphonenumber-js/max';
import examples from 'libphonenumber-js/mobile/examples';
import { useEffect, useId, useMemo, useState } from 'react';
import { detectCountry } from '@/lib/country';
import { CountryPicker } from './country-picker';
import { cn } from '@/lib/utils';

export interface PhoneValue {
  /** E.164 (e.g. +919876543210) when valid, otherwise '' */
  e164: string;
  valid: boolean;
  /** true once the user has typed something */
  touched: boolean;
}

const PRIORITY: CountryCode[] = ['IN', 'AE', 'US', 'GB', 'SG', 'CA', 'AU'];

/**
 * Country picker + national number. The country is auto-detected (time zone,
 * then browser region), its dial code is shown, the number formats as you
 * type and is validated against that country's mobile rules.
 */
export function PhoneInput({
  value,
  onChange,
  readOnly,
  autoFocus,
  invalid,
  label,
  className,
}: {
  /** Initial/controlled E.164 value (e.g. from the signed-in account). */
  value?: string;
  onChange: (v: PhoneValue) => void;
  readOnly?: boolean;
  autoFocus?: boolean;
  invalid?: boolean;
  label?: string;
  className?: string;
}) {
  const id = useId();
  const [country, setCountry] = useState<CountryCode>('IN');
  const [national, setNational] = useState('');
  const [touched, setTouched] = useState(false);

  // Auto-detect on the client (avoids a server/client mismatch).
  useEffect(() => {
    if (value) {
      const p = parsePhoneNumberFromString(value);
      if (p?.country) {
        setCountry(p.country);
        setNational(p.formatNational());
        return;
      }
    }
    setCountry(detectCountry());
  }, [value]);

  // Country names come from the browser's Intl data, which differs from the
  // server's: build the list only after mount to avoid a hydration mismatch.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const countries = useMemo(() => {
    if (!mounted) return { top: [], rest: [] };
    const names = new Intl.DisplayNames(['en'], { type: 'region' });
    const all = getCountries().map((c) => ({
      code: c,
      name: names.of(c) ?? c,
      dial: getCountryCallingCode(c),
    }));
    all.sort((a, b) => a.name.localeCompare(b.name));
    const top = PRIORITY.map((c) => all.find((x) => x.code === c)!).filter(Boolean);
    return { top, rest: all.filter((x) => !PRIORITY.includes(x.code)) };
  }, [mounted]);

  const emit = (c: CountryCode, n: string, t = true) => {
    const e164 = normalizeMobile(n, c) ?? '';
    onChange({ e164, valid: Boolean(e164), touched: t && n.trim().length > 0 });
  };

  // Show the number the way people type it after the dial code (no domestic "0" prefix).
  const example = getExampleNumber(country, examples)
    ?.formatInternational()
    .replace(/^\+\d+\s*/, '');
  const showError =
    invalid ?? (touched && national.trim().length > 0 && !normalizeMobile(national, country));

  return (
    <div className={className}>
      {label && (
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
      )}
      <div
        className={cn(
          'flex h-12 items-stretch overflow-hidden rounded-2xl border bg-white transition focus-within:border-gold focus-within:ring-4 focus-within:ring-gold/15',
          label && 'mt-2',
          showError ? 'border-rose-400' : 'border-ink/10',
          readOnly && 'bg-ink/5',
        )}
      >
        <CountryPicker
          value={country}
          dial={getCountryCallingCode(country)}
          disabled={readOnly}
          top={countries.top}
          rest={countries.rest}
          onChange={(code) => {
            const c = code as CountryCode;
            setCountry(c);
            emit(c, national);
          }}
        />
        <input
          id={id}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          autoFocus={autoFocus}
          readOnly={readOnly}
          value={national}
          placeholder={example ?? 'Mobile number'}
          onChange={(e) => {
            let v = e.target.value;
            // Pasted a full international number? Switch the country to match.
            if (v.trim().startsWith('+')) {
              const p = parsePhoneNumberFromString(v);
              if (p?.country) {
                setCountry(p.country);
                v = p.formatNational();
                setNational(v);
                setTouched(true);
                emit(p.country, v);
                return;
              }
            }
            const formatted = v.length < national.length ? v : new AsYouType(country).input(v);
            setNational(formatted);
            setTouched(true);
            emit(country, formatted);
          }}
          onBlur={() => setTouched(true)}
          className="min-w-0 flex-1 bg-transparent px-4 text-ink outline-none"
        />
      </div>
      {showError && (
        <p className="mt-1.5 text-xs text-rose-500">
          Enter a valid mobile number for{' '}
          {new Intl.DisplayNames(['en'], { type: 'region' }).of(country)}
        </p>
      )}
    </div>
  );
}
