import { cn } from '../../lib/cn';

interface SkeletonProps {
  className?: string;
}

/**
 * Minimal neutral skeleton block using subtle pulse animation and theme-matched
 * muted surfaces. Automatically respects `@media (prefers-reduced-motion: reduce)`.
 */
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

export function CommunityChannelListSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading channels">
      <div className="space-y-1.5">
        <Skeleton className="mx-2 h-2.5 w-16" />
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className="flex items-center gap-2 rounded-lg px-2.5 py-2">
            <Skeleton className="h-3.5 w-3.5 shrink-0" />
            <Skeleton className="h-3.5 w-24" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function CommunityFeedSkeleton() {
  return (
    <div
      className="grid grid-cols-1 gap-4 xl:grid-cols-2"
      aria-busy="true"
      aria-label="Loading community feed"
    >
      {[0, 1, 2, 3].map((idx) => (
        <div
          key={idx}
          className="flex flex-col justify-between rounded-xl border border-zinc-200 bg-white p-5 dark:border-white/10 dark:bg-zinc-900/80"
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-5 w-20" />
              <Skeleton className="h-3 w-14" />
            </div>
            <Skeleton className="mt-3 h-5 w-4/5" />
            <div className="mt-2.5 space-y-1.5">
              <Skeleton className="h-3.5 w-full" />
              <Skeleton className="h-3.5 w-5/6" />
            </div>
          </div>

          <div className="mt-5 flex items-center justify-between border-t border-zinc-100 pt-3.5 dark:border-white/5">
            <div className="flex items-center gap-2">
              <Skeleton className="h-6 w-6 rounded-md" />
              <Skeleton className="h-3.5 w-28" />
            </div>
            <div className="flex items-center gap-2">
              <Skeleton className="h-6 w-16 rounded-md" />
              <Skeleton className="h-6 w-10 rounded-md" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function ThreadRepliesSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading replies">
      {[0, 1].map((idx) => (
        <div
          key={idx}
          className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-zinc-900/80"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Skeleton className="h-6 w-6 rounded" />
              <Skeleton className="h-3.5 w-28" />
              <Skeleton className="h-4 w-20" />
            </div>
            <Skeleton className="h-3 w-20" />
          </div>
          <div className="mt-3 space-y-1.5">
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-2/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function GrievanceListSkeleton() {
  return (
    <div
      className="divide-y divide-zinc-200 overflow-hidden rounded-md border border-zinc-200 bg-white dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#111113]"
      aria-busy="true"
      aria-label="Loading grievances"
    >
      {[0, 1, 2, 3].map((idx) => (
        <div key={idx} className="flex items-start justify-between gap-3 px-4 py-3">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Skeleton className="h-5 w-16" />
              <Skeleton className="h-5 w-20" />
              <Skeleton className="h-5 w-24" />
            </div>
            <Skeleton className="h-4 w-3/4 max-w-sm" />
            <Skeleton className="h-3 w-36" />
          </div>
          <Skeleton className="mt-1 h-4 w-4 shrink-0" />
        </div>
      ))}
    </div>
  );
}

export function FeedbackListSkeleton() {
  return (
    <div
      className="divide-y divide-zinc-200 overflow-hidden rounded-md border border-zinc-200 bg-white dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#111113]"
      aria-busy="true"
      aria-label="Loading feedback list"
    >
      {[0, 1, 2, 3].map((idx) => (
        <div key={idx} className="flex items-start gap-3 px-4 py-3">
          <Skeleton className="mt-0.5 h-11 w-11 shrink-0 rounded-md" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <Skeleton className="h-5 w-16" />
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-5 w-18" />
            </div>
            <Skeleton className="h-4 w-2/3 max-w-md" />
            <Skeleton className="h-3 w-48" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function InsightsCardsSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading campus insights">
      <div className="grid grid-cols-1 divide-y divide-zinc-200 overflow-hidden rounded-md border border-zinc-200 bg-white sm:grid-cols-3 sm:divide-x sm:divide-y-0 dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#111113]">
        {[0, 1, 2].map((idx) => (
          <div key={idx} className="space-y-2 p-4">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-7 w-14" />
            <Skeleton className="h-3 w-32" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {[0, 1].map((idx) => (
          <div
            key={idx}
            className="overflow-hidden rounded-md border border-zinc-200 bg-white lg:col-span-6 dark:border-[#27272A] dark:bg-[#111113]"
          >
            <div className="flex items-center gap-2 border-b border-zinc-200 px-3.5 py-2.5 dark:border-[#27272A]">
              <Skeleton className="h-3.5 w-3.5" />
              <Skeleton className="h-3.5 w-36" />
            </div>
            <div className="space-y-3 p-3.5">
              {[0, 1, 2].map((row) => (
                <div key={row} className="space-y-1.5">
                  <div className="flex justify-between">
                    <Skeleton className="h-3 w-24" />
                    <Skeleton className="h-3 w-8" />
                  </div>
                  <Skeleton className="h-2 w-full" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function PlatformInsightsSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading platform insights">
      <div className="flex flex-col justify-between gap-3 rounded-md border border-zinc-200 bg-white p-4 lg:flex-row lg:items-center dark:border-[#27272A] dark:bg-[#111113]">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="h-5 w-16" />
          </div>
          <Skeleton className="h-3.5 w-80 max-w-full" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-8 w-44" />
          <Skeleton className="h-8 w-20" />
        </div>
      </div>

      <div className="grid grid-cols-1 divide-y divide-zinc-200 overflow-hidden rounded-md border border-zinc-200 bg-white sm:grid-cols-2 sm:divide-x sm:divide-y-0 xl:grid-cols-4 dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#111113]">
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className="space-y-2 p-4">
            <Skeleton className="h-3.5 w-28" />
            <Skeleton className="h-7 w-16" />
            <Skeleton className="h-3 w-36" />
          </div>
        ))}
      </div>

      <div className="rounded-md border border-zinc-200 bg-white p-4 dark:border-[#27272A] dark:bg-[#111113]">
        <Skeleton className="h-4 w-48" />
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((idx) => (
            <Skeleton key={idx} className="h-16 w-full" />
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-md border border-zinc-200 bg-white p-4 lg:col-span-8 dark:border-[#27272A] dark:bg-[#111113]">
          <Skeleton className="h-4 w-44" />
          <Skeleton className="mt-4 h-40 w-full" />
        </div>
        <div className="rounded-md border border-zinc-200 bg-white p-4 lg:col-span-4 dark:border-[#27272A] dark:bg-[#111113]">
          <Skeleton className="h-4 w-36" />
          <div className="mt-4 space-y-3">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="space-y-1.5">
                <Skeleton className="h-3 w-28" />
                <Skeleton className="h-2 w-full" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
