// "max" metadata: full per-country rules, including number types (mobile vs landline).
import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/max';

export type { CountryCode };

/**
 * Normalise a phone number to E.164 (e.g. "+919876543210") if — and only if —
 * it is a valid MOBILE number for its country (we send OTPs and WhatsApp/SMS
 * invites to it). `defaultCountry` is used when the input has no "+code".
 */
export function normalizeMobile(input: string, defaultCountry?: CountryCode): string | null {
  const p = parsePhoneNumberFromString(input.trim(), defaultCountry);
  if (!p || !p.isValid()) return null;
  const type = p.getType();
  // Some countries (e.g. US) can't tell mobile from landline: allow those.
  if (type && type !== 'MOBILE' && type !== 'FIXED_LINE_OR_MOBILE') return null;
  return p.number;
}
