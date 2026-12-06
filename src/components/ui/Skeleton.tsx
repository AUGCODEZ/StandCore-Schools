import { cn } from '../../lib/cn';

interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'animate-pulse rounded-md bg-zinc-200/80 dark:bg-zinc-800/80',
        className,
      )}
    />
  );
}

export function DashboardLoadingSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading dashboard">
      <div className="rounded-md border border-zinc-200 bg-white p-4 dark:border-[#27272A] dark:bg-[#111113]">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="mt-2 h-3.5 w-80 max-w-full" />
      </div>

      <div className="grid grid-cols-1 divide-y divide-zinc-200 rounded-md border border-zinc-200 bg-white sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4 dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#111113]">
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className="p-4">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="mt-2 h-6 w-16" />
          </div>
        ))}
      </div>

      <div className="rounded-md border border-zinc-200 bg-white p-4 dark:border-[#27272A] dark:bg-[#111113]">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="mt-3 h-24 w-full" />
      </div>
    </div>
  );
}
