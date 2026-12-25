import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  BarChart3,
  Bot,
  Building2,
  CalendarClock,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  Info,
  LayoutDashboard,
  LineChart,
  LogOut,
  Megaphone,
  MessageSquarePlus,
  Settings,
  ShieldAlert,
  ShieldCheck,
  UserCog,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { getNavigationForPermissions, ROLE_META } from '../../config/navigation';
import { useAuth } from '../../context/AuthContext';
import { useDevPreview } from '../../context/DevPreviewContext';
import { useGuestMode } from '../../context/GuestModeContext';
import { useWorkspaceIdentity } from '../../hooks/useWorkspaceIdentity';
import { cn } from '../../lib/cn';
import {
  BASE_TRANSITION,
  drawerVariants,
  FAST_TRANSITION,
  INDICATOR_SPRING,
  modalBackdropVariants,
} from '../../lib/motion';
import type { NavRouteId } from '../../types/dashboard';
import { BrandLogo } from '../ui/BrandLogo';
import { Tooltip } from '../ui/Tooltip';

interface SidebarProps {
  activeRoute: NavRouteId;
  onNavigate: (route: NavRouteId) => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
}

const ROUTE_ICONS: Record<NavRouteId, LucideIcon> = {
  dashboard: LayoutDashboard,
  grievances: ShieldAlert,
  community: Users,
  announcements: Megaphone,
  polls: BarChart3,
  events: CalendarDays,
  'academic-years': CalendarDays,
  users: UserCog,
  insights: LineChart,
  'case-management': ShieldCheck,
  'support-sessions': CalendarClock,
  schools: Building2,
  'platform-insights': Activity,
  'relay-ai': Bot,
  feedback: MessageSquarePlus,
  settings: Settings,
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'SC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function Sidebar({
  activeRoute,
  onNavigate,
  isCollapsed,
  onToggleCollapse,
  isMobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const { profile, school, signOut } = useAuth();
  const { exitPreview } = useDevPreview();
  const { exitGuestMode } = useGuestMode();
  const {
    activeRole,
    permissions,
    isAuthenticated,
    isPreviewActive,
    isGuestMode,
  } = useWorkspaceIdentity();

  const navItems = getNavigationForPermissions(permissions);
  const roleMeta = ROLE_META[activeRole];

  const displayName = isGuestMode
    ? `Guest Visitor · ${roleMeta.shortLabel}`
    : profile?.full_name?.trim() ||
      profile?.email ||
      `${roleMeta.label} Preview`;
  const schoolSubtitle = isGuestMode
    ? 'DEMO-ACADEMY'
    : school?.school_code ??
      (activeRole === 'super_admin' ? 'PLATFORM' : 'UNLINKED');
  const initials = isGuestMode
    ? 'GV'
    : profile?.full_name
      ? getInitials(profile.full_name)
      : roleMeta.shortLabel.slice(0, 2).toUpperCase();

  const handleSelectRoute = (route: NavRouteId) => {
    onNavigate(route);
    onCloseMobile();
  };

  const handleExitOrLogout = () => {
    onCloseMobile();
    if (isAuthenticated) {
      void signOut();
    } else if (isGuestMode) {
      exitGuestMode();
      if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
        window.history.pushState({}, '', '/login');
      }
    } else if (isPreviewActive) {
      exitPreview();
    }
  };

  const renderSidebarInner = (mode: 'desktop' | 'mobile') => {
    const collapsed = mode === 'desktop' && isCollapsed;
    const indicatorGroup = mode === 'desktop' ? 'desktop' : 'mobile';

    return (
      <aside
        aria-label="Primary navigation"
        className="flex h-full w-full flex-col border-r border-zinc-200/80 bg-white/95 dark:border-white/[0.07] dark:bg-[#0D0D0F]"
      >
        {/* Brand Lockup */}
        <div
          className={cn(
            'flex h-14 shrink-0 items-center border-b border-zinc-200/80 dark:border-white/[0.07]',
            collapsed ? 'justify-center px-2' : 'justify-between px-3.5',
          )}
        >
          <button
            type="button"
            onClick={() => handleSelectRoute('dashboard')}
            className={cn(
              'flex cursor-pointer items-center gap-2.5 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500',
              collapsed && 'justify-center',
            )}
          >
            <BrandLogo size={collapsed ? 'xs' : 'sm'} />
            {!collapsed && (
              <div className="min-w-0 leading-tight">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
                    StandCore
                  </span>
                  <span className="font-mono text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                    Schools
                  </span>
                </div>
                <p className="truncate text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                  {roleMeta.workspaceTitle}
                </p>
              </div>
            )}
          </button>

          {mode === 'mobile' ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-[#FAFAFA]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            !collapsed && (
              <Tooltip content="Collapse sidebar" side="right">
                <button
                  type="button"
                  onClick={onToggleCollapse}
                  aria-label="Collapse sidebar"
                  className="cursor-pointer rounded-md p-1 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-[#FAFAFA]"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
              </Tooltip>
            )
          )}
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-3">
          {!collapsed && (
            <div className="px-2.5 pb-1.5 font-mono text-[10px] font-medium uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              Navigation
            </div>
          )}

          {collapsed && mode === 'desktop' && (
            <div className="mb-2 flex justify-center">
              <Tooltip content="Expand sidebar" side="right">
                <button
                  type="button"
                  onClick={onToggleCollapse}
                  aria-label="Expand sidebar"
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-zinc-200 bg-zinc-50 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
                >
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </Tooltip>
            </div>
          )}

          {navItems.map((item) => {
            const Icon = ROUTE_ICONS[item.id] ?? CircleDot;
            const isActive = activeRoute === item.id;
            const navButton = (
              <motion.button
                key={item.id}
                type="button"
                data-tour-id={`nav-${item.id}`}
                onClick={() => handleSelectRoute(item.id)}
                aria-current={isActive ? 'page' : undefined}
                whileHover={collapsed ? undefined : { x: 1 }}
                whileTap={{ scale: 0.99 }}
                transition={FAST_TRANSITION}
                  className={cn(
                    'group relative flex min-h-11 w-full cursor-pointer items-center rounded-lg px-2.5 py-2 text-left text-[13px] font-medium tracking-[-0.01em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 lg:min-h-0 lg:py-1.5',
                    collapsed ? 'justify-center' : 'justify-between gap-2',
                    isActive
                      ? 'text-zinc-900 dark:text-[#FAFAFA]'
                      : 'text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-900 dark:text-[#A1A1AA] dark:hover:bg-white/[0.04] dark:hover:text-[#FAFAFA]',
                  )}
                >
                {isActive && (
                  <motion.span
                    layoutId={`sidebar-active-${indicatorGroup}`}
                    transition={INDICATOR_SPRING}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-lg border border-zinc-200/80 bg-zinc-100/90 shadow-2xs dark:border-white/[0.08] dark:bg-white/[0.06]"
                  >
                    <span className="absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-r bg-emerald-500" />
                  </motion.span>
                )}

                <span className="relative z-10 flex items-center gap-2.5 truncate">
                  <Icon
                    className={cn(
                      'h-4 w-4 shrink-0 transition-colors',
                      isActive
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-zinc-400 group-hover:text-zinc-700 dark:text-zinc-500 dark:group-hover:text-[#FAFAFA]',
                    )}
                    aria-hidden="true"
                  />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </span>

                {!collapsed && item.badge && (
                  <span className="relative z-10 rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0 font-mono text-[10px] text-zinc-500 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#A1A1AA]">
                    {item.badge}
                  </span>
                )}
              </motion.button>
            );

            if (collapsed) {
              return (
                <div key={item.id} className="flex justify-center">
                  <Tooltip content={item.label} side="right">
                    {navButton}
                  </Tooltip>
                </div>
              );
            }

            return navButton;
          })}
        </nav>

        {/* Bottom Sidebar: User Profile, Account & Logout */}
        <div className="shrink-0 space-y-2 border-t border-zinc-200/80 p-2.5 dark:border-white/[0.07]">
          <div
            className={cn(
              'rounded-lg border border-zinc-200/85 bg-zinc-50/80 p-2 dark:border-white/[0.07] dark:bg-white/[0.03]',
              collapsed && 'flex justify-center p-1.5',
            )}
          >
            <div className="flex items-center gap-2.5">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-zinc-200 bg-white font-mono text-[11px] font-semibold text-zinc-800 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]">
                {initials}
              </div>
              {!collapsed && (
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium text-zinc-900 dark:text-[#FAFAFA]">
                    {displayName}
                  </div>
                  <div className="truncate font-mono text-[10px] text-zinc-500 dark:text-[#A1A1AA]">
                    {isGuestMode ? `Read-Only · ${schoolSubtitle}` : `${roleMeta.shortLabel} · ${schoolSubtitle}`}
                  </div>
                </div>
              )}
            </div>
          </div>

          {collapsed ? (
            <div className="flex flex-col items-center gap-1.5">
              <Tooltip content="Account & Settings" side="right">
                <button
                  type="button"
                  onClick={() => handleSelectRoute('settings')}
                  aria-label="Account and Settings"
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-600 transition-colors hover:bg-zinc-50 hover:text-zinc-900 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
                >
                  <Info className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </Tooltip>

              <Tooltip content={isAuthenticated ? 'Logout' : 'Exit Preview'} side="right">
                <button
                  type="button"
                  onClick={handleExitOrLogout}
                  aria-label={isAuthenticated ? 'Logout' : 'Exit Preview'}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-600 transition-colors hover:border-rose-300 hover:text-rose-600 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:border-rose-500/40 dark:hover:text-rose-400"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </Tooltip>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => handleSelectRoute('settings')}
                className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2 py-1 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 lg:min-h-0 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
              >
                <Info className="h-3 w-3" aria-hidden="true" />
                <span>Account</span>
              </button>

              <button
                type="button"
                onClick={handleExitOrLogout}
                className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2 py-1 text-xs font-medium text-zinc-700 transition-colors hover:border-rose-300 hover:text-rose-600 lg:min-h-0 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:border-rose-500/40 dark:hover:text-rose-400"
              >
                <LogOut className="h-3 w-3" aria-hidden="true" />
                <span>{isAuthenticated ? 'Logout' : 'Exit'}</span>
              </button>
            </div>
          )}
        </div>
      </aside>
    );
  };

  return (
    <>
      <motion.div
        initial={false}
        animate={{ width: isCollapsed ? 68 : 244 }}
        transition={BASE_TRANSITION}
        className="hidden print:hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:overflow-hidden"
      >
        {renderSidebarInner('desktop')}
      </motion.div>

      <AnimatePresence>
        {isMobileOpen && (
          <div className="fixed inset-0 z-40 flex lg:hidden">
            <motion.div
              aria-hidden="true"
              variants={modalBackdropVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              onClick={onCloseMobile}
              className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            />
            <motion.div
              variants={drawerVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="relative z-50 h-dvh w-64 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
            >
              {renderSidebarInner('mobile')}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
