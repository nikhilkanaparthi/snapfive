/**
 * Plans = storage × hosting period, prepaid.
 * PLACEHOLDER PRICES — confirm with the business before launch. Prices in paise.
 */
export interface PlanConfig {
  id: string;
  audience: 'personal' | 'studio';
  name: string;
  storageGb: number;
  months: number;
  pricePaise: number;
  highlights: readonly string[];
  featured?: boolean;
}

export const PLANS: readonly PlanConfig[] = [
  {
    id: 'event-25g-6m',
    audience: 'personal',
    name: 'Event',
    storageGb: 25,
    months: 6,
    pricePaise: 99_900,
    highlights: ['Up to ~8,000 photos', 'Unlimited guests', 'WhatsApp invites'],
  },
  {
    id: 'event-100g-12m',
    audience: 'personal',
    name: 'Event Plus',
    storageGb: 100,
    months: 12,
    pricePaise: 249_900,
    highlights: ['Up to ~30,000 photos', 'Per-album guest access', 'Original-quality downloads'],
    featured: true,
  },
  {
    id: 'studio-1t-12m',
    audience: 'studio',
    name: 'Studio',
    storageGb: 1024,
    months: 12,
    pricePaise: 1_499_900,
    highlights: [
      'Pooled across all clients',
      'Your logo & colours',
      'GST tax invoices',
      'Team seats',
    ],
  },
];

export function formatInr(paise: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(paise / 100);
}

/**
 * Split a GST-inclusive price into taxable value + tax. Intra-state supply
 * (same state code as the seller) → CGST + SGST; inter-state → IGST. The
 * buyer's state comes from their GSTIN (first two digits) when they have one;
 * otherwise (B2C) the seller's state is used.
 */
export function gstBreakdown(totalPaise: number, sellerState: string, buyerGstin?: string | null) {
  const taxable = Math.round((totalPaise * 100) / (100 + 18));
  const tax = totalPaise - taxable;
  const buyerState = buyerGstin?.slice(0, 2) ?? sellerState;
  if (buyerState === sellerState) {
    const cgst = Math.floor(tax / 2);
    return { taxable, cgst, sgst: tax - cgst, igst: 0 };
  }
  return { taxable, cgst: 0, sgst: 0, igst: tax };
}
