import { useState, type ReactNode } from 'react';
import { IS_DEV_PREVIEW_ENABLED } from '../../context/DevPreviewContext';
import { useGuestMode } from '../../context/GuestModeContext';
import { useWorkspaceIdentity } from '../../hooks/useWorkspaceIdentity';
import { cn } from '../../lib/cn';
import type { NavRouteId } from '../../types/dashboard';
import { GuestDemoTour } from '../guest/GuestDemoTour';
import { Button } from '../ui/Button';
import { Sidebar } from './Sidebar';
import { TopNav } from './TopNav';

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
  const { exitGuestMode, restartTour } = useGuestMode();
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
    <div className="min-h-screen bg-[#FAFAFA] text-[#09090B] transition-colors duration-200 dark:bg-[#09090B] dark:text-[#FAFAFA]">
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
          'flex min-h-screen flex-col transition-[padding] duration-250 ease-out',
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
            className="flex flex-wrap items-center justify-center gap-2.5 border-b border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-800 dark:text-emerald-300"
          >
            <span>
              Guest Preview Mode — Sample campus data only. Sign in with your School ID to submit or view real records.
            </span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleRestartTour}
            >
              Demo Tour
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleExitGuest}
            >
              Sign In / Exit Guest Mode
            </Button>
          </div>
        )}

        {IS_DEV_PREVIEW_ENABLED && isPreviewActive && (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-1 text-center font-mono text-[11px] text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300">
            DEV PREVIEW MODE &mdash; UI inspection only. No real database permissions granted.
          </div>
        )}

        <main className="flex-1">
          <div className="mx-auto w-full max-w-6xl px-4 py-5 sm:px-6">
            {children}
          </div>
        </main>
      </div>

      <GuestDemoTour onNavigate={onNavigate} />
    </div>
  );
}
