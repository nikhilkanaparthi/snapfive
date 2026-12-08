'use client';

import * as RS from '@radix-ui/react-select';
import { Check, ChevronDown, ChevronUp } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface SelectOption {
  value: string;
  label: ReactNode;
  /** Optional second line, e.g. what a choice means. */
  description?: ReactNode;
  /** Optional leading icon. */
  icon?: ReactNode;
  /** Draw a divider above this option (e.g. before "+ New client…"). */
  separator?: boolean;
  disabled?: boolean;
}

// Radix reserves '' for "nothing selected"; map it so '' stays a real choice.
const EMPTY = '__empty__';
const enc = (v: string) => (v === '' ? EMPTY : v);
const dec = (v: string) => (v === EMPTY ? '' : v);

/**
 * Premium dropdown: keyboard, type-ahead and screen readers handled by Radix;
 * opens with a soft scale-and-fade from the trigger, ticks the current choice.
 */
export function Select({
  value,
  onValueChange,
  options,
  placeholder = 'Choose…',
  size = 'md',
  className,
  disabled,
  'aria-label': ariaLabel,
}: {
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  /** md: form field (h-12). sm: compact (h-10). pill: rounded, inline in toolbars. */
  size?: 'md' | 'sm' | 'pill';
  className?: string;
  disabled?: boolean;
  'aria-label'?: string;
}) {
  const current = options.find((o) => o.value === value);
  // '' with no '' option means "nothing chosen yet": show the placeholder.
  const rootValue = current ? enc(value) : '';
  return (
    <RS.Root value={rootValue} onValueChange={(v) => onValueChange(dec(v))} disabled={disabled}>
      <RS.Trigger
        aria-label={ariaLabel}
        className={cn(
          'press group inline-flex w-full items-center justify-between gap-2 border border-ink/10 bg-white text-left text-ink outline-none transition',
          'hover:border-ink/20 focus-visible:border-gold focus-visible:ring-4 focus-visible:ring-gold/15',
          'data-[state=open]:border-gold data-[state=open]:ring-4 data-[state=open]:ring-gold/15',
          'disabled:cursor-not-allowed disabled:opacity-50',
          size === 'md' && 'h-12 rounded-2xl px-4 text-base',
          size === 'sm' && 'h-10 rounded-xl px-3 text-sm',
          size === 'pill' && 'h-10 w-auto rounded-full pl-4 pr-3 text-sm font-medium',
          className,
        )}
      >
        <span className="flex min-w-0 items-center gap-2 truncate">
          {current?.icon && <span className="shrink-0 text-ink/50">{current.icon}</span>}
          <RS.Value placeholder={<span className="text-ink/40">{placeholder}</span>}>
            {current ? <span className="truncate">{current.label}</span> : undefined}
          </RS.Value>
        </span>
        <RS.Icon asChild>
          <ChevronDown className="h-4 w-4 shrink-0 text-ink/40 transition-transform duration-300 group-data-[state=open]:rotate-180" />
        </RS.Icon>
      </RS.Trigger>
      <RS.Portal>
        <RS.Content
          position="popper"
          sideOffset={8}
          collisionPadding={12}
          className={cn(
            'menu-pop z-[100] max-h-[min(var(--radix-select-content-available-height),22rem)] min-w-[var(--radix-select-trigger-width)] overflow-hidden',
            'rounded-2xl border border-ink/10 bg-white/95 p-1.5 text-ink shadow-lift backdrop-blur-xl',
          )}
        >
          <RS.ScrollUpButton className="flex h-6 items-center justify-center text-ink/40">
            <ChevronUp className="h-4 w-4" />
          </RS.ScrollUpButton>
          <RS.Viewport>
            {options.map((o) => (
              <div key={o.value}>
                {o.separator && <RS.Separator className="mx-2 my-1.5 h-px bg-ink/10" />}
                <RS.Item
                  value={enc(o.value)}
                  disabled={o.disabled}
                  className={cn(
                    'relative flex cursor-pointer select-none items-center gap-3 rounded-xl py-2.5 pl-3 pr-9 text-sm outline-none transition-colors',
                    'data-[highlighted]:bg-gold-light/60 data-[state=checked]:font-medium',
                    'data-[disabled]:pointer-events-none data-[disabled]:opacity-40',
                  )}
                >
                  {o.icon && <span className="shrink-0 text-ink/50">{o.icon}</span>}
                  <span className="min-w-0">
                    <RS.ItemText>{o.label}</RS.ItemText>
                    {o.description && (
                      <span className="mt-0.5 block text-xs font-normal text-ink/50">
                        {o.description}
                      </span>
                    )}
                  </span>
                  <RS.ItemIndicator className="absolute right-3 text-gold-dark">
                    <Check className="h-4 w-4" />
                  </RS.ItemIndicator>
                </RS.Item>
              </div>
            ))}
          </RS.Viewport>
          <RS.ScrollDownButton className="flex h-6 items-center justify-center text-ink/40">
            <ChevronDown className="h-4 w-4" />
          </RS.ScrollDownButton>
        </RS.Content>
      </RS.Portal>
    </RS.Root>
  );
}
