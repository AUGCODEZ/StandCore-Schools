import { Skeleton } from '../../components/ui/Skeleton';

export function SessionLoadingScreen() {
  return (
    <div
      aria-busy="true"
      aria-label="Verifying session"
      className="flex min-h-screen flex-col items-center justify-center bg-[#FAFAFA] px-4 dark:bg-[#09090B]"
    >
      <div className="w-full max-w-sm space-y-4 rounded-md border border-zinc-200 bg-white p-5 dark:border-[#27272A] dark:bg-[#111113]">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-md border border-zinc-200 bg-zinc-900 font-mono text-[11px] font-semibold text-white dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]">
            SC
          </div>
          <div className="space-y-0.5">
            <p className="text-xs font-semibold text-zinc-900 dark:text-[#FAFAFA]">
              Verifying StandCore Schools session
            </p>
            <p className="font-mono text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
              Checking profile &amp; school access…
            </p>
          </div>
        </div>
        <div className="space-y-2">
          <Skeleton className="h-2 w-full" />
          <Skeleton className="h-2 w-2/3" />
        </div>
      </div>
    </div>
  );
}
