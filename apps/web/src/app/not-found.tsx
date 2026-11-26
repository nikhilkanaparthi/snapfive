import Link from 'next/link';
import { EventBackground } from '@/components/backgrounds/event-background';
import { Button } from '@/components/ui/button';

export default function NotFound() {
  return (
    <main className="relative isolate grid min-h-screen place-items-center text-white">
      <EventBackground type="custom" />
      <div className="relative text-center">
        <p className="font-display text-7xl">404</p>
        <p className="mt-3 text-white/70">
          This page doesn&apos;t exist — or you don&apos;t have access to it.
        </p>
        <Button asChild variant="gold" className="mt-8">
          <Link href="/">Back home</Link>
        </Button>
      </div>
    </main>
  );
}
