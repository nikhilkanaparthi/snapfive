'use client';

import { Fragment, useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * The event name writes itself in, letter by letter. Words never break
 * mid-word; screen readers get the plain text once.
 */
export function LetterReveal({
  text,
  className,
  delay = 0.15,
  step = 0.03,
}: {
  text: string;
  className?: string;
  delay?: number;
  step?: number;
}) {
  let k = 0;
  const words = text.split(' ');
  return (
    <span className={className}>
      <span className="sr-only">{text}</span>
      {words.map((word, w) => (
        <Fragment key={w}>
          <span aria-hidden className="inline-block whitespace-nowrap">
            {Array.from(word).map((ch, i) => (
              <span
                key={i}
                className="anim-letter"
                style={{ '--delay': `${delay + k++ * step}s` } as CSSProperties}
              >
                {ch}
              </span>
            ))}
          </span>
          {/* A normal space between words, so long names wrap between words. */}
          {w < words.length - 1 && ' '}
        </Fragment>
      ))}
    </span>
  );
}

// One shared observer for every revealed element on the page.
let observer: IntersectionObserver | null = null;
function getObserver() {
  if (!observer && typeof IntersectionObserver !== 'undefined')
    observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) {
            e.target.classList.add('is-in');
            observer!.unobserve(e.target);
          }
      },
      { rootMargin: '0px 0px -8% 0px' },
    );
  return observer;
}

/**
 * Rises into place the first time it scrolls into view. `index` staggers
 * neighbours by 40 ms so a row arrives as a ripple, not all at once.
 */
export function Reveal({
  children,
  index = 0,
  className,
}: {
  children: ReactNode;
  index?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    const o = getObserver();
    if (!el) return;
    if (!o) {
      el.classList.add('is-in');
      return;
    }
    o.observe(el);
    return () => o.unobserve(el);
  }, []);
  return (
    <div
      ref={ref}
      className={cn('reveal', className)}
      style={{ '--delay': `${(index % 8) * 0.04}s` } as CSSProperties}
    >
      {children}
    </div>
  );
}
