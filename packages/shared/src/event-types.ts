/**
 * Event types only pre-fill album templates, wording and the visual theme.
 * Nothing in the product is wedding-specific.
 */
export const EVENT_TYPES = [
  'wedding',
  'birthday',
  'corporate',
  'school',
  'festival',
  'custom',
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export interface EventTheme {
  /** Gradient stops used for cards, covers and placeholder tiles. */
  palette: readonly [string, string, string];
  accent: string;
  /** true = dark background, light text. Every type's living mood is dark. */
  dark: boolean;
}

export interface EventTypeConfig {
  type: EventType;
  label: string;
  tagline: string;
  emoji: string;
  albumTemplates: readonly string[];
  theme: EventTheme;
}

export const EVENT_TYPE_CONFIG: Record<EventType, EventTypeConfig> = {
  wedding: {
    type: 'wedding',
    label: 'Wedding',
    tagline: 'Every ritual, every smile, beautifully kept.',
    emoji: '💍',
    albumTemplates: ['Haldi', 'Mehendi', 'Sangeet', 'Wedding', 'Reception'],
    theme: { palette: ['#fdf2f0', '#f6d7cf', '#d9a86c'], accent: '#b8873b', dark: true },
  },
  birthday: {
    type: 'birthday',
    label: 'Birthday',
    tagline: 'Candles, cake and all the chaos in between.',
    emoji: '🎂',
    albumTemplates: ['Cake cutting', 'Party', 'Family', 'Candids'],
    theme: { palette: ['#fff7ed', '#fbcfe8', '#a78bfa'], accent: '#ec4899', dark: true },
  },
  corporate: {
    type: 'corporate',
    label: 'Corporate',
    tagline: 'Keynotes, offsites and award nights — shared securely.',
    emoji: '🏢',
    albumTemplates: ['Keynote', 'Sessions', 'Team', 'Awards'],
    theme: { palette: ['#0b1220', '#13244a', '#3b82f6'], accent: '#60a5fa', dark: true },
  },
  school: {
    type: 'school',
    label: 'School',
    tagline: 'Annual days and sports days, only for families.',
    emoji: '🎓',
    albumTemplates: ['Annual day', 'Sports day', 'Prize distribution', 'Class photos'],
    theme: { palette: ['#f0fdf4', '#bbf7d0', '#facc15'], accent: '#16a34a', dark: true },
  },
  festival: {
    type: 'festival',
    label: 'Festival',
    tagline: 'Diyas, colours and the whole family together.',
    emoji: '🪔',
    albumTemplates: ['Puja', 'Celebrations', 'Family', 'Night lights'],
    theme: { palette: ['#1a0b2e', '#5b1a4a', '#f59e0b'], accent: '#fbbf24', dark: true },
  },
  custom: {
    type: 'custom',
    label: 'Custom',
    tagline: 'Any gathering worth remembering.',
    emoji: '✨',
    albumTemplates: ['Highlights', 'All photos'],
    theme: { palette: ['#0f172a', '#312e81', '#14b8a6'], accent: '#5eead4', dark: true },
  },
};
