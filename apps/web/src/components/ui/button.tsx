import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from './slot';
import { cn } from '@/lib/utils';
import type { ButtonHTMLAttributes } from 'react';

const buttonVariants = cva(
  'press inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-2xl font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-40',
  {
    variants: {
      variant: {
        primary: 'bg-ink text-ivory hover:bg-ink-700 shadow-lift',
        gold: 'bg-gold text-ink hover:brightness-105 shadow-[0_12px_30px_-12px_rgba(244,161,29,0.9)]',
        teal: 'bg-teal text-white hover:bg-teal-dark shadow-lift',
        glass: 'border border-white/20 bg-white/10 text-white backdrop-blur-md hover:bg-white/20',
        outline: 'border border-ink/15 bg-white/70 text-ink hover:bg-white',
        ghost: 'text-current hover:bg-black/5',
      },
      size: { sm: 'h-9 px-4 text-sm', md: 'h-11 px-6 text-sm', lg: 'h-12 px-8 text-base' },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({ className, variant, size, asChild, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : 'button';
  return <Comp className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
