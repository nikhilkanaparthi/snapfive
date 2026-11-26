'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useMe } from '@/components/auth/auth-provider';
import { FullPageSpinner, RequireAuth } from '@/components/auth/require-auth';
import { Logo } from '@/components/logo';
import { ActivityView } from '@/components/workspace/activity-view';

export default function PersonalActivityPage() {
  return (
    <RequireAuth>
      <Inner />
    </RequireAuth>
  );
}

function Inner() {
  const { data: me } = useMe();
  const ws = me?.workspaces.find((w) => w.type === 'personal');
  if (!ws) return <FullPageSpinner />;
  return (
    <div className="min-h-screen bg-[#f6f3ee]">
      <header className="container flex h-16 items-center justify-between">
        <Logo />
        <Link
          href="/host"
          className="inline-flex items-center gap-2 text-sm text-ink/60 hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" /> My events
        </Link>
      </header>
      <main className="container py-6">
        <ActivityView workspaceId={ws.id} />
      </main>
    </div>
  );
}
