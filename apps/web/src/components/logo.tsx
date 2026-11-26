import { APP_NAME } from '@snap5/shared';
import Link from 'next/link';
import { cn } from '@/lib/utils';

export function Logo({ className, light }: { className?: string; light?: boolean }) {
  return (
    <Link
      href="/"
      className={cn('group inline-flex items-center gap-2.5', className)}
      aria-label={APP_NAME}
    >
      <span className="relative grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-gold-light via-gold to-gold-dark shadow-[0_8px_24px_-8px_rgba(201,164,92,0.9)]">
        <svg
          viewBox="0 0 24 24"
          className="h-5 w-5 text-ink transition-transform duration-700 group-hover:rotate-[60deg]"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M12 3l3.5 6M21 12h-7M16.5 19.8L13 13.7M7.5 19.8l3.5-6M3 12h7M7.5 4.2l3.5 6" />
        </svg>
      </span>
      <span
        className={cn(
          'font-display text-xl font-semibold tracking-tight',
          light ? 'text-white' : 'text-ink',
        )}
      >
        {APP_NAME}
      </span>
    </Link>
  );
}
