import { useId, useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import {
  BookOpen,
  Compass,
  GraduationCap,
  LogIn,
  ShieldCheck,
} from 'lucide-react';
import { IS_DEV_PREVIEW_ENABLED } from '../../context/DevPreviewContext';
import {
  useGuestMode,
  type GuestPreviewRole,
} from '../../context/GuestModeContext';
import { useWorkspaceIdentity } from '../../hooks/useWorkspaceIdentity';
import { cn } from '../../lib/cn';
import { FAST_TRANSITION } from '../../lib/motion';
import type { NavRouteId } from '../../types/dashboard';
import { GuestDemoTour } from '../guest/GuestDemoTour';
import { Button } from '../ui/Button';
import { MobileBottomNav } from './MobileBottomNav';
import { Sidebar } from './Sidebar';
import { TopNav } from './TopNav';

const GUEST_ROLE_OPTIONS: ReadonlyArray<{
  id: GuestPreviewRole;
  label: string;
  icon: typeof GraduationCap;
}> = [
  { id: 'student', label: 'Student', icon: GraduationCap },
  { id: 'teacher', label: 'Teacher', icon: BookOpen },
  { id: 'principal', label: 'Principal', icon: ShieldCheck },
];

interface DashboardShellProps {
  activeRoute: NavRouteId;
  onNavigate: (route: NavRouteId) => void;
  children: ReactNode;
}

export function DashboardShell({
  activeRoute,
  onNavigate,
  children,
}: DashboardShellProps) {
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const roleSwitchLayoutId = useId();
  const {
    guestPreviewRole,
    setGuestPreviewRole,
    exitGuestMode,
    restartTour,
  } = useGuestMode();
  const { isPreviewActive, isGuestMode } = useWorkspaceIdentity();

  const handleRestartTour = () => {
    restartTour();
    onNavigate('dashboard');
  };

  const handleExitGuest = () => {
    exitGuestMode();
    if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
      window.history.pushState({}, '', '/login');
    }
  };

  return (
    <div className="min-h-dvh overflow-x-clip bg-[#FAFAFA] text-[#09090B] transition-colors duration-200 dark:bg-[#09090B] dark:text-[#FAFAFA]">
      <Sidebar
        activeRoute={activeRoute}
        onNavigate={onNavigate}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed((prev) => !prev)}
        isMobileOpen={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
      />

      <div
        className={cn(
          'flex min-h-dvh flex-col transition-[padding] duration-250 ease-out',
          isSidebarCollapsed ? 'lg:pl-[68px]' : 'lg:pl-[244px]',
        )}
      >
        <TopNav
          activeRoute={activeRoute}
          onNavigate={onNavigate}
          onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
        />

        {isGuestMode && (
          <div
            role="status"
            className="border-b border-cyan-500/20 bg-gradient-to-r from-cyan-500/[0.06] via-emerald-500/[0.04] to-cyan-500/[0.06] px-4 py-2 text-xs backdrop-blur-sm print:hidden dark:border-cyan-500/20 dark:from-[#090D12] dark:via-[#0D1318] dark:to-[#090D12]"
          >
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2.5">
              <div className="flex min-w-0 items-center gap-2 text-zinc-700 dark:text-zinc-300">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.85)]"
                />
                <span className="truncate sm:whitespace-normal">
                  Guest Preview Mode — Sample campus data only. Sign in with your School ID to submit or view real records.
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="group"
                  aria-label="Guest preview role switcher"
                  className="inline-flex items-center gap-0.5 rounded-lg border border-zinc-200/90 bg-white/90 p-0.5 shadow-xs dark:border-white/10 dark:bg-[#09090B]/90"
                >
                  <span className="hidden px-2 font-mono text-[10px] font-medium uppercase tracking-wider text-zinc-500 sm:inline dark:text-zinc-400">
                    Viewing as:
                  </span>
                  {GUEST_ROLE_OPTIONS.map((option) => {
                    const isSelected = guestPreviewRole === option.id;
                    const RoleIcon = option.icon;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => setGuestPreviewRole(option.id)}
                        className={cn(
                          'relative inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400',
                          isSelected
                            ? 'text-cyan-700 dark:text-cyan-300'
                            : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100',
                        )}
                      >
                        {isSelected && (
                          <motion.span
                            layoutId={`guest-role-${roleSwitchLayoutId}`}
                            transition={FAST_TRANSITION}
                            aria-hidden="true"
                            className="absolute inset-0 rounded-md border border-cyan-500/40 bg-cyan-500/12 shadow-[0_0_12px_rgba(34,211,238,0.14)] dark:border-cyan-400/40 dark:bg-cyan-400/10"
                          />
                        )}
                        <RoleIcon
                          className="relative z-10 h-3 w-3 shrink-0"
                          aria-hidden="true"
                        />
                        <span className="relative z-10">{option.label}</span>
                      </button>
                    );
                  })}
                </div>

                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleRestartTour}
                >
                  <Compass className="h-3 w-3 text-cyan-500 dark:text-cyan-400" aria-hidden="true" />
                  Demo Tour
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleExitGuest}
                >
                  <LogIn className="h-3 w-3" aria-hidden="true" />
                  Sign In / Exit Guest Mode
                </Button>
              </div>
            </div>
          </div>
        )}

        {IS_DEV_PREVIEW_ENABLED && isPreviewActive && (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-1 text-center font-mono text-[11px] text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300">
            DEV PREVIEW MODE &mdash; UI inspection only. No real database permissions granted.
          </div>
        )}

        <main className="flex-1 min-w-0">
          <div className="mx-auto w-full max-w-6xl px-4 pt-5 pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:px-6 md:py-5">
            {children}
          </div>
        </main>
      </div>

      <MobileBottomNav activeRoute={activeRoute} onNavigate={onNavigate} />
      <GuestDemoTour onNavigate={onNavigate} />
    </div>
  );
}
