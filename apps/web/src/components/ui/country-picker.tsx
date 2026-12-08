'use client';

import * as Popover from '@radix-ui/react-popover';
import { Check, ChevronDown, Search } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { flagOf } from '@/lib/country';
import { cn } from '@/lib/utils';

export interface CountryRow {
  code: string;
  name: string;
  dial: string;
}

/**
 * Searchable country picker for the phone field: type a name, code or dial
 * code ("ind", "AE", "+44"), move with the arrow keys, Enter to choose.
 */
export function CountryPicker({
  value,
  dial,
  onChange,
  top,
  rest,
  disabled,
}: {
  value: string;
  /** Dial code of `value`, shown on the button even before the list loads. */
  dial: string;
  onChange: (code: string) => void;
  top: CountryRow[];
  rest: CountryRow[];
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();
  const listRef = useRef<HTMLDivElement>(null);

  const query = q.trim().toLowerCase().replace(/^\+/, '');
  const rows = useMemo(() => {
    const match = (c: CountryRow) =>
      !query ||
      c.name.toLowerCase().includes(query) ||
      c.code.toLowerCase() === query ||
      c.dial.startsWith(query);
    // With no search, show Popular first; while searching, one flat list.
    return query
      ? [...top, ...rest].filter(match).map((c) => ({ ...c, group: null as string | null }))
      : [
          ...top.map((c, i) => ({ ...c, group: i === 0 ? 'Popular' : null })),
          ...rest.map((c, i) => ({ ...c, group: i === 0 ? 'All countries' : null })),
        ];
  }, [query, top, rest]);

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    if (!open) return;
    const i = Math.max(
      0,
      rows.findIndex((r) => r.code === value),
    );
    setActive(query ? 0 : i);
    // Wait for the list to render, then bring the current country into view.
    requestAnimationFrame(() =>
      listRef.current
        ?.querySelector(`[data-i="${query ? 0 : i}"]`)
        ?.scrollIntoView({ block: 'center' }),
    );
    // Only when opening.
  }, [open]);

  const choose = (code: string) => {
    onChange(code);
    setOpen(false);
    setQ('');
  };
  const move = (d: number) => {
    const next = Math.min(rows.length - 1, Math.max(0, active + d));
    setActive(next);
    listRef.current?.querySelector(`[data-i="${next}"]`)?.scrollIntoView({ block: 'nearest' });
  };

  const current = [...top, ...rest].find((c) => c.code === value);

  return (
    <Popover.Root open={open} onOpenChange={(o) => (setOpen(o), o || setQ(''))}>
      <Popover.Trigger
        disabled={disabled}
        aria-label={`Country: ${current?.name ?? value}`}
        className="press group flex h-full items-center gap-1.5 border-r border-ink/10 pl-3 pr-2.5 outline-none transition hover:bg-ink/[0.03] focus-visible:bg-gold-light/40 disabled:cursor-default"
      >
        <span className="text-base">{flagOf(value)}</span>
        <span className="text-sm text-ink/70">+{dial}</span>
        {!disabled && (
          <ChevronDown className="h-3.5 w-3.5 text-ink/40 transition-transform duration-300 group-data-[state=open]:rotate-180" />
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={8}
          collisionPadding={12}
          className="menu-pop z-[100] w-[min(22rem,calc(100vw-24px))] overflow-hidden rounded-2xl border border-ink/10 bg-white/95 text-ink shadow-lift backdrop-blur-xl"
        >
          <div className="flex items-center gap-2 border-b border-ink/10 px-3">
            <Search className="h-4 w-4 shrink-0 text-ink/40" />
            <input
              autoFocus
              role="combobox"
              aria-expanded
              aria-controls={listId}
              aria-activedescendant={rows[active] ? `${listId}-${rows[active].code}` : undefined}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                const row = rows[active];
                if (e.key === 'ArrowDown') move(1);
                else if (e.key === 'ArrowUp') move(-1);
                else if (e.key === 'Enter' && row) choose(row.code);
                else return;
                e.preventDefault();
              }}
              placeholder="Search country or code"
              className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-ink/40"
            />
          </div>
          <div ref={listRef} id={listId} role="listbox" className="max-h-72 overflow-y-auto p-1.5">
            {rows.length === 0 && (
              <p className="px-3 py-6 text-center text-sm text-ink/50">No country matches “{q}”</p>
            )}
            {rows.map((c, i) => (
              <div key={c.code}>
                {c.group && (
                  <p className="px-3 pb-1 pt-2 text-[11px] font-medium uppercase tracking-[0.16em] text-ink/40">
                    {c.group}
                  </p>
                )}
                <div
                  id={`${listId}-${c.code}`}
                  data-i={i}
                  role="option"
                  aria-selected={c.code === value}
                  onMouseMove={() => setActive(i)}
                  onClick={() => choose(c.code)}
                  className={cn(
                    'flex cursor-pointer items-center gap-3 rounded-xl py-2.5 pl-3 pr-3 text-sm transition-colors',
                    i === active && 'bg-gold-light/60',
                    c.code === value && 'font-medium',
                  )}
                >
                  <span className="text-base">{flagOf(c.code)}</span>
                  <span className="min-w-0 flex-1 truncate">{c.name}</span>
                  <span className="text-ink/45">+{c.dial}</span>
                  {c.code === value ? (
                    <Check className="h-4 w-4 text-gold-dark" />
                  ) : (
                    <span className="w-4" />
                  )}
                </div>
              </div>
            ))}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
