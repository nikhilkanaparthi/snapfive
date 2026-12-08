'use client';

import type { Action, EventRole, EventType } from '@snap5/shared';
import { firebaseAuth } from './firebase';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: { message?: string | string[]; code?: string; provider?: string } | null,
  ) {
    const m = body?.message;
    super(Array.isArray(m) ? m.join(', ') : (m ?? `Request failed (${status})`));
  }
}

/** Set by AuthProvider: shows the "verify it's you" dialog and resolves once re-verified. */
type StepUpHandler = (provider?: string) => Promise<void>;
let stepUpHandler: StepUpHandler | null = null;
export function setStepUpHandler(h: StepUpHandler | null) {
  stepUpHandler = h;
}

/**
 * Calls the API with the current Firebase ID token. If the API asks for a
 * recent sign-in (step-up), prompts the user to re-verify, then retries once.
 * Tokens are never stored by us — Firebase keeps and refreshes them.
 */
export async function api<T>(
  path: string,
  init: { method?: string; body?: unknown } = {},
  allowStepUp = true,
): Promise<T> {
  const user = firebaseAuth().currentUser;
  if (!user) throw new ApiError(401, { message: 'Please sign in' });
  const res = await fetch(`${API_URL}${path}`, {
    method: init.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${await user.getIdToken()}`,
      ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    credentials: 'omit',
    cache: 'no-store',
  });
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => null);
  if (res.status === 401 && body?.code === 'recent_auth_required' && allowStepUp && stepUpHandler) {
    await stepUpHandler(body.provider);
    await user.getIdToken(true);
    return api<T>(path, init, false);
  }
  if (!res.ok) throw new ApiError(res.status, body);
  return body as T;
}

// ---- API types ----
export interface WorkspaceSummary {
  id: string;
  type: 'studio' | 'personal';
  name: string;
  role: 'owner' | 'studio_staff';
}
export interface SharedEvent {
  id: string;
  title: string;
  type: EventType;
  role: 'host' | 'viewer';
  by: string;
  byType: 'studio' | 'personal';
}
export interface Me {
  user: { id: string; displayName: string | null; email: string | null; phone: string | null };
  provider: string;
  workspaces: WorkspaceSummary[];
  sharedEvents: SharedEvent[];
}
export interface Team {
  viewerRole: 'owner' | 'studio_staff';
  members: {
    userId: string;
    role: 'owner' | 'studio_staff';
    name: string | null;
    email: string | null;
    phone: string | null;
    joinedAt: string;
    isYou: boolean;
  }[];
  invites: { id: string; target: string; expiresAt: string; createdAt: string }[];
}
export interface CreatedInvite {
  id: string;
  target: string;
  expiresAt: string;
  link: string;
}

/** Only allow same-site relative redirects (prevents open redirects via ?next=). */
export function safeNext(next: string | null | undefined, fallback = '/'): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\'))
    return fallback;
  return next;
}

/** Where a signed-in user belongs. */
export function homeFor(me: Me): string {
  if (me.workspaces.some((w) => w.type === 'studio')) return '/dashboard';
  if (me.workspaces.some((w) => w.type === 'personal')) return '/host';
  if (me.sharedEvents.length) return '/shared';
  return '/onboarding';
}

// ---- Sprint 2 types ----

export interface Quota {
  usedBytes: number;
  limitBytes: number;
}
export interface EventSummary {
  id: string;
  type: EventType;
  title: string;
  eventDate: string | null;
  status: 'active' | 'grace' | 'archived' | 'deleted';
  createdAt: string;
  clientId: string | null;
  clientName: string | null;
  photoCount: number;
  albumCount: number;
}
export interface AlbumSummary {
  id: string;
  name: string;
  sortOrder: number;
  photoCount: number;
}
export interface EventDetail {
  id: string;
  type: EventType;
  title: string;
  eventDate: string | null;
  status: EventSummary['status'];
  hostCanUpload: boolean;
  clientId: string | null;
  workspaceId: string;
  workspaceName: string;
  workspaceType: 'studio' | 'personal';
  role: EventRole;
  permissions: Record<Action, boolean>;
  albums: AlbumSummary[];
  quota: Quota | null;
}
export interface PhotoItem {
  id: string;
  filename: string | null;
  status: 'pending' | 'processing' | 'ready' | 'failed';
  bytes: number;
  width: number | null;
  height: number | null;
  /** Main colours (#rrggbb), used to theme the page to match the photos. */
  colors?: string[] | null;
  takenAt: string | null;
  createdAt: string;
  thumbUrl?: string | null;
  webUrl?: string | null;
}
export interface Client {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
}

/** `precise`: one decimal below 100 (e.g. 15.6 GB), so used + left visibly add up. */
export function formatBytes(n: number, precise = false): string {
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  const shown = v < (precise ? 100 : 10) ? String(Number(v.toFixed(1))) : String(Math.round(v));
  return `${shown} ${units[i]}`;
}

// ---- Sprint 3: décor ----
export interface DecorItem {
  id: string;
  kind: 'image' | 'video' | 'audio';
  status: 'pending' | 'processing' | 'ready' | 'failed';
  filename: string | null;
  width: number | null;
  height: number | null;
  durationSec: number | null;
  sortOrder: number;
  url: string | null;
  hdUrl: string | null;
  sdUrl: string | null;
  posterUrl: string | null;
  audioUrl: string | null;
}
export interface ThemeSettings {
  id: string;
  albumId: string | null;
  preset: 'royal' | 'floral' | 'minimal' | 'party' | 'corporate' | 'custom';
  accent: string;
  font: 'serif' | 'serif_italic' | 'sans';
  overlayMode: 'dark' | 'light' | 'blur';
  overlayStrength: number;
  transition: 'crossfade' | 'zoom';
  intervalSec: number;
  placement: 'cover' | 'cover_and_grid';
  shuffle: boolean;
  musicEnabled: boolean;
  musicMediaId: string | null;
}
export interface ThemeView {
  theme: ThemeSettings | null;
  inherited: boolean;
  items: DecorItem[];
  music: DecorItem | null;
  canManage: boolean;
  usage: { bytes: number; freeBytes: number } | null;
}

// ---- Sprint 4: people ----
export interface Person {
  memberId: string;
  userId: string;
  role: 'host' | 'viewer';
  albumAccess: 'all' | 'selected';
  albumIds: string[];
  canDownload: boolean;
  groupId: string | null;
  joinedAt: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  isYou: boolean;
}
export interface People {
  viewerRole: EventRole;
  assignableRoles: ('host' | 'viewer')[];
  members: Person[];
  invites: {
    id: string;
    role: 'host' | 'viewer';
    target: string | null;
    channel: string | null;
    expiresAt: string;
  }[];
  groups: { id: string; name: string; albumIds: string[] }[];
}
