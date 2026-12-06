import { Clock } from 'lucide-react';
import { getGrievanceStatusMeta } from '../../services';
import type { GrievanceHistoryEntry } from '../../types/database';
import { Badge } from '../ui/Badge';

interface GrievanceTimelineProps {
  history: readonly GrievanceHistoryEntry[];
}

export function formatGrievanceTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Displays chronological status transitions and resolution notes from `grievance_history`.
 */
export function GrievanceTimeline({ history }: GrievanceTimelineProps) {
  if (history.length === 0) {
    return (
      <p className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500">
        No status history entries recorded yet.
      </p>
    );
  }

  return (
    <ol className="space-y-2.5 border-l border-zinc-200 pl-3.5 dark:border-[#27272A]">
      {history.map((entry) => {
        const nextMeta = getGrievanceStatusMeta(entry.new_status);
        const prevMeta = entry.old_status
          ? getGrievanceStatusMeta(entry.old_status)
          : null;

        return (
          <li key={entry.id} className="relative space-y-1">
            <span
              aria-hidden="true"
              className="absolute -left-[18px] top-1.5 h-2 w-2 rounded-full border border-white bg-emerald-500 dark:border-[#111113]"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {prevMeta && (
                  <>
                    <span className="font-mono text-[10px] text-zinc-400 dark:text-zinc-500">
                      {prevMeta.label}
                    </span>
                    <span className="font-mono text-[10px] text-zinc-400 dark:text-zinc-500">
                      &rarr;
                    </span>
                  </>
                )}
                <Badge variant={nextMeta.badgeVariant}>{nextMeta.label}</Badge>
              </div>
              <span className="inline-flex items-center gap-1 font-mono text-[10px] text-zinc-400 dark:text-zinc-500">
                <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                {formatGrievanceTimestamp(entry.created_at)}
              </span>
            </div>
            {entry.note && (
              <p className="text-xs leading-relaxed text-zinc-600 dark:text-[#A1A1AA]">
                {entry.note}
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
