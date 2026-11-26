import { z } from 'zod';
import type { EventType } from './event-types';

/** Event themes & background décor (CLAUDE.md, Sprint 3). */
export const VIBE_PRESETS = ['royal', 'floral', 'minimal', 'party', 'corporate', 'custom'] as const;
export type VibePreset = (typeof VIBE_PRESETS)[number];
export const THEME_FONTS = ['serif', 'serif_italic', 'sans'] as const;
export const OVERLAY_MODES = ['dark', 'light', 'blur'] as const;
export const TRANSITIONS = ['crossfade', 'zoom'] as const;
export const PLACEMENTS = ['cover', 'cover_and_grid'] as const;
export const MEDIA_KINDS = ['image', 'video', 'audio'] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

export interface PresetStyle {
  label: string;
  accent: string;
  font: (typeof THEME_FONTS)[number];
  overlayMode: (typeof OVERLAY_MODES)[number];
  overlayStrength: number;
}

export const PRESET_STYLES: Record<VibePreset, PresetStyle> = {
  royal: {
    label: 'Royal',
    accent: '#c9a45c',
    font: 'serif',
    overlayMode: 'dark',
    overlayStrength: 40,
  },
  floral: {
    label: 'Floral',
    accent: '#d97a8c',
    font: 'serif_italic',
    overlayMode: 'light',
    overlayStrength: 30,
  },
  minimal: {
    label: 'Minimal',
    accent: '#1c1917',
    font: 'sans',
    overlayMode: 'light',
    overlayStrength: 20,
  },
  party: {
    label: 'Party',
    accent: '#ec4899',
    font: 'sans',
    overlayMode: 'dark',
    overlayStrength: 35,
  },
  corporate: {
    label: 'Corporate',
    accent: '#3b82f6',
    font: 'sans',
    overlayMode: 'dark',
    overlayStrength: 45,
  },
  custom: {
    label: 'Custom',
    accent: '#c9a45c',
    font: 'serif',
    overlayMode: 'dark',
    overlayStrength: 35,
  },
};

export const DEFAULT_PRESET: Record<EventType, VibePreset> = {
  wedding: 'royal',
  birthday: 'party',
  corporate: 'corporate',
  school: 'minimal',
  festival: 'royal',
  custom: 'minimal',
};

export const DECOR_LIMITS = {
  maxItems: 10, // images + videos per theme
  freeBytesPerEvent: 500 * 1024 * 1024,
  maxBytes: {
    image: 25 * 1024 * 1024,
    video: 200 * 1024 * 1024,
    audio: 30 * 1024 * 1024,
  } as Record<MediaKind, number>,
  types: {
    image: ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'],
    video: ['video/mp4', 'video/quicktime', 'video/webm'],
    audio: ['audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/x-m4a', 'audio/wav', 'audio/ogg'],
  } as Record<MediaKind, readonly string[]>,
} as const;

const uuid = z.string().uuid();

export const updateThemeSchema = z
  .object({
    albumId: uuid.nullable().optional(),
    preset: z.enum(VIBE_PRESETS).optional(),
    accent: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .optional(),
    font: z.enum(THEME_FONTS).optional(),
    overlayMode: z.enum(OVERLAY_MODES).optional(),
    overlayStrength: z.number().int().min(0).max(80).optional(),
    transition: z.enum(TRANSITIONS).optional(),
    intervalSec: z.number().int().min(5).max(15).optional(),
    placement: z.enum(PLACEMENTS).optional(),
    shuffle: z.boolean().optional(),
    musicEnabled: z.boolean().optional(),
  })
  .strict();
export type UpdateThemeInput = z.infer<typeof updateThemeSchema>;

export const createDecorUploadSchema = z
  .object({
    albumId: uuid.nullable().optional(),
    kind: z.enum(MEDIA_KINDS),
    filename: z.string().min(1).max(200),
    size: z.number().int().positive(),
    contentType: z.string().min(3).max(100),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.size > DECOR_LIMITS.maxBytes[v.kind])
      ctx.addIssue({
        code: 'custom',
        path: ['size'],
        message: `Too large for ${v.kind} (max ${DECOR_LIMITS.maxBytes[v.kind] / 1048576} MB)`,
      });
    if (!DECOR_LIMITS.types[v.kind].includes(v.contentType))
      ctx.addIssue({
        code: 'custom',
        path: ['contentType'],
        message: `Unsupported ${v.kind} type`,
      });
  });
export type CreateDecorUploadInput = z.infer<typeof createDecorUploadSchema>;
