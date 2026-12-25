import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

interface EmptyModuleStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  statusLabel?: string;
  action?: ReactNode;
  compact?: boolean;
  className?: string;
}

export function EmptyModuleState({
  icon: Icon,
  title,
  description,
  statusLabel,
  action,
  compact = false,
  className,
}: EmptyModuleStateProps) {
  return (
    <div
      className={cn(
        'flex items-start justify-between gap-3 rounded-xl border border-dashed border-zinc-200/85 bg-zinc-50/40 dark:border-white/[0.08] dark:bg-white/[0.02]',
        compact ? 'p-3.5' : 'p-4',
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <Icon
          className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400 dark:text-zinc-500"
          aria-hidden="true"
        />
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-xs font-medium text-zinc-900 dark:text-[#FAFAFA]">
              {title}
            </h4>
            {statusLabel && (
              <span className="rounded-full border border-zinc-200/80 bg-zinc-100/80 px-2 py-0.5 text-[10px] font-medium text-zinc-500 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-zinc-400">
                {statusLabel}
              </span>
            )}
          </div>
          <p className="text-xs leading-relaxed text-zinc-500 dark:text-[#A1A1AA]">
            {description}
          </p>
          {action && <div className="pt-2">{action}</div>}
        </div>
      </div>
    </div>
  );
}
