import { useState, type ReactNode } from 'react';
import { IS_DEV_PREVIEW_ENABLED } from '../../context/DevPreviewContext';
import { useWorkspaceIdentity } from '../../hooks/useWorkspaceIdentity';
import { cn } from '../../lib/cn';
import type { NavRouteId } from '../../types/dashboard';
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
  const { isPreviewActive } = useWorkspaceIdentity();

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
    </div>
  );
}
