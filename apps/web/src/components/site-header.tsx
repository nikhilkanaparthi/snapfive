import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { Logo } from './logo';
import { Button } from './ui/button';

export async function SiteHeader() {
  const t = await getTranslations('common');
  const links = [
    ['#events', t('nav.events')],
    ['#features', t('nav.features')],
    ['#security', t('nav.security')],
    ['#pricing', t('nav.pricing')],
    ['/dashboard', t('nav.dashboard')],
  ] as const;
  return (
    <header className="fixed inset-x-0 top-0 z-50">
      <div className="container mt-3">
        <div className="glass-light flex h-14 items-center justify-between rounded-full pl-4 pr-2">
          <Logo />
          <nav className="hidden items-center gap-7 text-sm text-ink/70 md:flex">
            {links.map(([href, label]) => (
              <Link key={href} href={href} className="transition-colors hover:text-ink">
                {label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="sm" className="hidden sm:inline-flex">
              {t('signIn')}
            </Button>
            <Button asChild size="sm">
              <Link href="/onboarding">{t('getStarted')}</Link>
            </Button>
          </div>
        </div>
      </div>
    </header>
  );
}
