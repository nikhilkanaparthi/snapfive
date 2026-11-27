import { describe, expect, it } from 'vitest';
import { normalizeMobile } from './phone';
import { phoneSchema } from './schemas';

describe('international mobile numbers', () => {
  it('accepts valid mobiles from many countries and normalises to E.164', () => {
    expect(normalizeMobile('+91 98765 43210')).toBe('+919876543210');
    expect(normalizeMobile('98765 43210', 'IN')).toBe('+919876543210');
    expect(normalizeMobile('07911 123456', 'GB')).toBe('+447911123456');
    expect(normalizeMobile('(201) 555-0123', 'US')).toBe('+12015550123');
    expect(normalizeMobile('050 123 4567', 'AE')).toBe('+971501234567');
    expect(normalizeMobile('8123 4567', 'SG')).toBe('+6581234567');
  });
  it('rejects wrong lengths, landlines and junk', () => {
    expect(normalizeMobile('98765', 'IN')).toBeNull(); // too short
    expect(normalizeMobile('+91 22 2345 6789')).toBeNull(); // Mumbai landline
    expect(normalizeMobile('020 7946 0958', 'GB')).toBeNull(); // London landline
    expect(normalizeMobile('not a number', 'IN')).toBeNull();
    expect(normalizeMobile('12345')).toBeNull(); // no country code
  });
  it('the shared schema stores E.164 and explains failures', () => {
    expect(phoneSchema.parse('+44 7911 123456')).toBe('+447911123456');
    const r = phoneSchema.safeParse('+91 12345');
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toMatch(/valid mobile number/);
  });
});
