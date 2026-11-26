import { describe, expect, it } from 'vitest';
import { gstBreakdown } from './plans';

describe('gstBreakdown', () => {
  it('splits an inclusive price into taxable + CGST/SGST within the state', () => {
    const r = gstBreakdown(1_499_900, '29');
    expect(r.taxable + r.cgst + r.sgst + r.igst).toBe(1_499_900);
    expect(r.igst).toBe(0);
    expect(Math.abs(r.cgst - r.sgst)).toBeLessThanOrEqual(1);
    expect(r.taxable).toBe(1_271_102);
  });
  it('uses IGST when the buyer GSTIN is from another state', () => {
    const r = gstBreakdown(99_900, '29', '27AAPFU0939F1ZV');
    expect(r).toMatchObject({ cgst: 0, sgst: 0 });
    expect(r.taxable + r.igst).toBe(99_900);
  });
});
