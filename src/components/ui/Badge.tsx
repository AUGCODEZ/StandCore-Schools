import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

type BadgeVariant = 'emerald' | 'neutral' | 'amber' | 'rose';

interface BadgeProps {
  variant?: BadgeVariant;
  children: ReactNode;
  className?: string;
}

const variantClasses: Record<BadgeVariant, string> = {
  emerald:
    'border-emerald-200/80 bg-emerald-50/90 text-emerald-700 dark:border-emerald-500/25 dark:bg-emerald-500/10 dark:text-emerald-400',
  neutral:
    'border-zinc-200/80 bg-zinc-100/80 text-zinc-700 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-[#A1A1AA]',
  amber:
    'border-amber-200/80 bg-amber-50/90 text-amber-700 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-400',
  rose:
    'border-rose-200/80 bg-rose-50/90 text-rose-700 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-400',
};

export function Badge({ variant = 'neutral', children, className }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium tracking-[-0.01em]',
        variantClasses[variant],
        className,
      )}
    >
      {children}
    </span>
  );
}
