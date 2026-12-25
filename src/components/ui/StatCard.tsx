import type { LucideIcon } from 'lucide-react';
import { cn } from '../../lib/cn';
import { AnimatedNumber } from './AnimatedNumber';

interface StatCardProps {
  label: string;
  value: string;
  sublabel: string;
  icon: LucideIcon;
  monoValue?: boolean;
  animationKey?: string;
  className?: string;
}

export function StatCard({
  label,
  value,
  sublabel,
  icon: Icon,
  monoValue = false,
  animationKey,
  className,
}: StatCardProps) {
  return (
    <div
      className={cn(
        'flex flex-col justify-between gap-2.5 p-4 transition-colors hover:bg-zinc-50/70 dark:hover:bg-white/[0.02]',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-zinc-500 dark:text-[#A1A1AA]">
          {label}
        </span>
        <Icon
          className="h-3.5 w-3.5 shrink-0 text-zinc-400 dark:text-zinc-500"
          aria-hidden="true"
        />
      </div>

      <div className="space-y-0.5">
        <div
          className={cn(
            'text-lg font-semibold tabular-nums tracking-tight text-zinc-900 dark:text-[#FAFAFA]',
            monoValue && 'font-mono text-base tabular-nums',
          )}
        >
          <AnimatedNumber
            value={value}
            animationKey={animationKey ?? `stat:${label}`}
          />
        </div>
        <p className="truncate text-xs text-zinc-500 dark:text-[#A1A1AA]">
          {sublabel}
        </p>
      </div>
    </div>
  );
}
