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
