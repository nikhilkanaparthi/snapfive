'use client';

import { PLANS } from '@snap5/shared';
import {
  Activity,
  LayoutGrid,
  LogOut,
  Settings,
  Shield,
  Trash2,
  UserRound,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { useAuth, useMe } from '@/components/auth/auth-provider';
import { FullPageSpinner, RequireAuth } from '@/components/auth/require-auth';
import { Logo } from '@/components/logo';
import type { Me, WorkspaceSummary } from '@/lib/api';
import { cn } from '@/lib/utils';

interface StudioCtx {
  me: Me;
  workspace: WorkspaceSummary;
}
const Ctx = createContext<StudioCtx | null>(null);
export function useStudio(): StudioCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStudio outside DashboardShell');
  return v;
}

export function DashboardShell({ children }: { children: ReactNode }) {
  return (
    <RequireAuth>
      <StudioLoader>{children}</StudioLoader>
    </RequireAuth>
  );
}

function StudioLoader({ children }: { children: ReactNode }) {
  const { data: me, isLoading } = useMe();
  const router = useRouter();
  const workspace = me?.workspaces.find((w) => w.type === 'studio');
  useEffect(() => {
    if (me && !workspace) router.replace('/onboarding?as=studio');
  }, [me, workspace, router]);
  if (isLoading || !me || !workspace) return <FullPageSpinner />;
  return (
    <Ctx.Provider value={{ me, workspace }}>
      <Frame>{children}</Frame>
    </Ctx.Provider>
  );
}

function Frame({ children }: { children: ReactNode }) {
  const t = useTranslations('studio');
  const ta = useTranslations('auth');
  const { me, workspace } = useStudio();
  const { signOut } = useAuth();
  const path = usePathname();
  const plan = PLANS.find((p) => p.audience === 'studio')!;
  const name = me.user.displayName ?? me.user.phone ?? me.user.email ?? '';
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  const owner = workspace.role === 'owner';
  const nav = [
    { href: '/dashboard', icon: LayoutGrid, label: 'Events' },
    { href: '/dashboard/clients', icon: UserRound, label: t('clients') },
    { href: '/dashboard/team', icon: Users, label: t('team') },
    { href: owner ? '/dashboard/plan' : null, icon: Shield, label: t('plan') },
    { href: owner ? '/dashboard/trash' : null, icon: Trash2, label: 'Trash' },
    { href: owner ? '/dashboard/activity' : null, icon: Activity, label: 'Activity' },
    { href: null, icon: Settings, label: 'Branding' },
  ];

  return (
    <div className="flex min-h-screen bg-[#f6f3ee]">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-ink/5 bg-ink p-5 text-ivory md:flex">
        <Logo light />
        <div className="mt-8 rounded-2xl bg-white/5 p-3">
          <p className="text-xs text-ivory/50">{t('workspace')}</p>
          <p className="truncate font-medium">{workspace.name}</p>
          <p className="mt-0.5 text-xs text-gold-light">
            {workspace.role === 'owner' ? 'Owner' : 'Team member'}
          </p>
        </div>
        <nav className="mt-6 space-y-1">
          {nav.map(({ href, icon: Icon, label }) =>
            href ? (
              <Link
                key={label}
                href={href}
                className={cn(
                  'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition',
                  path === href ? 'bg-white/10 text-white' : 'text-ivory/60 hover:text-white',
                )}
              >
                <Icon className="h-4 w-4" /> {label}
              </Link>
            ) : (
              <span
                key={label}
                title="Coming soon"
                className="flex cursor-default items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-ivory/30"
              >
                <Icon className="h-4 w-4" /> {label}
              </span>
            ),
          )}
        </nav>
        <div className="mt-auto space-y-3">
          <div className="rounded-2xl bg-gradient-to-br from-gold/25 to-transparent p-4 text-sm">
            <p className="font-medium">
              {t('plan')} · {plan.storageGb / 1024} TB
            </p>
            <p className="mt-1 text-ivory/60">
              {owner ? 'Manage in Plan' : 'Managed by the owner'}
            </p>
          </div>
          <button
            onClick={() => void signOut()}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-ivory/60 hover:text-white"
          >
            <LogOut className="h-4 w-4" /> {ta('signOut')}
          </button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-6 lg:p-10">
        <div className="mb-2 flex items-center justify-between md:hidden">
          <Logo />
          <button onClick={() => void signOut()} aria-label={ta('signOut')}>
            <LogOut className="h-5 w-5" />
          </button>
        </div>
        <p className="text-sm text-ink/50">
          {greeting}
          {name ? `, ${name}` : ''}
        </p>
        {children}
        <nav className="fixed inset-x-4 bottom-4 flex justify-around rounded-full bg-ink p-2 text-ivory shadow-lift md:hidden">
          {nav
            .filter((n) => n.href)
            .map(({ href, icon: Icon, label }) => (
              <Link
                key={label}
                href={href!}
                className={cn(
                  'flex items-center gap-2 rounded-full px-4 py-2 text-sm',
                  path === href && 'bg-white/10',
                )}
              >
                <Icon className="h-4 w-4" /> {label}
              </Link>
            ))}
        </nav>
      </main>
    </div>
  );
}
