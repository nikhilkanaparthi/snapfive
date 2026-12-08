'use client';

import { HardDrive } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { formatBytes, type Quota } from '@/lib/api';
import { cn } from '@/lib/utils';

/**
 * Storage at a glance for a host: how much is used, how much is left, one bar.
 * Only shows "Get more space" when it's nearly full.
 */
export function StorageCard({
  quota,
  planHref,
  className,
}: {
  quota: Quota;
  planHref: string;
  className?: string;
}) {
  const t = useTranslations('host.storageCard');
  const used = Math.max(0, quota.usedBytes);
  const total = Math.max(0, quota.limitBytes);
  const left = Math.max(0, total - used);
  const pct = total > 0 ? Math.min(100, (used / total) * 100) : 100;
  const level = pct >= 95 ? 'full' : pct >= 80 ? 'almost' : 'ok';

  // Bar grows in from zero on first paint.
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(pct));
    return () => cancelAnimationFrame(id);
  }, [pct]);

  return (
    <section className={cn('rounded-3xl bg-white p-6 shadow-sm', className)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="inline-flex items-center gap-2 text-sm font-medium text-ink/60">
          <HardDrive className="h-4 w-4" /> {t('title')}
        </h2>
        {level !== 'ok' && (
          <Button asChild variant="gold" size="sm">
            <Link href={planHref}>{t('getMore')}</Link>
          </Button>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
        <p className="font-display text-3xl">
          {formatBytes(used, true)}{' '}
          <span className="text-base font-normal text-ink/50">{t('used')}</span>
        </p>
        <p
          className={cn(
            'font-display text-3xl',
            level === 'full'
              ? 'text-rose-600'
              : level === 'almost'
                ? 'text-gold-dark'
                : 'text-teal',
          )}
        >
          {formatBytes(left, true)}{' '}
          <span className="text-base font-normal text-ink/50">{t('left')}</span>
        </p>
      </div>

      <div
        role="progressbar"
        aria-label={t('title')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pct)}
        className="mt-4 h-3 overflow-hidden rounded-full bg-ink/[0.07]"
      >
        <div
          className={cn(
            'h-full rounded-full transition-[width] duration-1000 ease-out',
            level === 'full' ? 'bg-rose-500' : level === 'almost' ? 'bg-gold' : 'bg-teal',
          )}
          style={{ width: `${shown}%` }}
        />
      </div>

      <p className="mt-3 text-sm text-ink/55">
        {level === 'full'
          ? t('full')
          : level === 'almost'
            ? t('almost')
            : t('note', { total: formatBytes(total, true) })}
      </p>
    </section>
  );
}
