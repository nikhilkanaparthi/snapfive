'use client';

import Link from 'next/link';
import { useAuth, useMe } from '@/components/auth/auth-provider';
import { Button } from '@/components/ui/button';
import { homeFor } from '@/lib/api';

export function HeaderAuth({ signIn, getStarted }: { signIn: string; getStarted: string }) {
  const { user } = useAuth();
  const { data: me } = useMe();
  if (user) {
    return (
      <Button asChild size="sm">
        <Link href={me ? homeFor(me) : '/dashboard'}>
          Open {me?.workspaces[0]?.name ?? 'dashboard'}
        </Link>
      </Button>
    );
  }
  return (
    <>
      <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
        <Link href="/sign-in">{signIn}</Link>
      </Button>
      <Button asChild size="sm">
        <Link href="/onboarding">{getStarted}</Link>
      </Button>
    </>
  );
}
