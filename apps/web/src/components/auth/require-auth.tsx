'use client';

import { Loader2 } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { useAuth } from './auth-provider';

/** Client-side gate for signed-in pages. The API enforces access regardless. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const path = usePathname();
  useEffect(() => {
    if (!loading && !user) router.replace(`/sign-in?next=${encodeURIComponent(path)}`);
  }, [loading, user, router, path]);
  if (loading || !user) return <FullPageSpinner />;
  return <>{children}</>;
}

export function FullPageSpinner() {
  return (
    <div className="grid min-h-screen place-items-center bg-ivory">
      <Loader2 className="h-6 w-6 animate-spin text-gold-dark" />
    </div>
  );
}
