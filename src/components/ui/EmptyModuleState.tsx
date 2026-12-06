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
        'flex items-start justify-between gap-3 rounded-md border border-dashed border-zinc-200 bg-zinc-50/50 dark:border-[#27272A] dark:bg-[#09090B]/60',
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
              <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500">
                [{statusLabel}]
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
