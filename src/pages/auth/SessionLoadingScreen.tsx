import { BrandLogo } from '../../components/ui/BrandLogo';
import { Skeleton } from '../../components/ui/Skeleton';

export function SessionLoadingScreen() {
  return (
    <div
      aria-busy="true"
      aria-label="Verifying session"
      className="flex min-h-dvh flex-col items-center justify-center bg-[#FAFAFA] px-4 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] dark:bg-[#09090B]"
    >
      <div className="w-full max-w-sm space-y-4 rounded-md border border-zinc-200 bg-white p-5 dark:border-[#27272A] dark:bg-[#111113]">
        <div className="flex items-center gap-2.5">
          <BrandLogo size="sm" />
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
