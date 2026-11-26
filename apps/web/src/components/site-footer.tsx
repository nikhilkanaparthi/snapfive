import { APP_NAME } from '@snap5/shared';
import Link from 'next/link';
import { Logo } from './logo';

export function SiteFooter() {
  return (
    <footer className="border-t border-white/10 bg-ink text-ivory/60">
      <div className="container flex flex-col items-start justify-between gap-6 py-12 text-sm md:flex-row md:items-center">
        <Logo light />
        <nav className="flex gap-5">
          <Link href="/legal/privacy" className="hover:text-ivory">
            Privacy
          </Link>
          <Link href="/legal/terms" className="hover:text-ivory">
            Terms
          </Link>
          <Link href="/legal/refunds" className="hover:text-ivory">
            Refunds
          </Link>
        </nav>
        <p>
          © {new Date().getFullYear()} {APP_NAME}
        </p>
      </div>
    </footer>
  );
}
