import type { EventType } from '@snap5/shared';

/** Illustrative demo content for the public preview pages. Not real customer data. */
export const DEMO_EVENTS: Record<
  EventType,
  {
    title: string;
    date: string;
    by: string;
    workspace: 'studio' | 'personal';
    guests: number;
    photos: number;
  }
> = {
  wedding: {
    title: 'Riya & Kabir',
    date: '14 Feb 2026 · Udaipur',
    by: 'Lumen Studio',
    workspace: 'studio',
    guests: 214,
    photos: 2840,
  },
  birthday: {
    title: 'Aarav turns 5',
    date: '2 Mar 2026 · Pune',
    by: 'Neha Sharma',
    workspace: 'personal',
    guests: 38,
    photos: 412,
  },
  corporate: {
    title: 'Northwind Offsite 2026',
    date: '18 Jan 2026 · Goa',
    by: 'Frame & Co.',
    workspace: 'studio',
    guests: 160,
    photos: 1320,
  },
  school: {
    title: 'Annual Day — Class of 2026',
    date: '20 Dec 2025 · Bengaluru',
    by: 'Brightpath Photography',
    workspace: 'studio',
    guests: 420,
    photos: 1875,
  },
  festival: {
    title: 'Iyer Family Diwali',
    date: '1 Nov 2026 · Chennai',
    by: 'Lakshmi Iyer',
    workspace: 'personal',
    guests: 26,
    photos: 390,
  },
  custom: {
    title: 'Reunion Under the Stars',
    date: '9 Aug 2026 · Rishikesh',
    by: 'Wanderlight Studio',
    workspace: 'studio',
    guests: 64,
    photos: 720,
  },
};
