import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  CheckCheck,
  ChevronDown,
  LogOut,
  Menu,
  Search,
  Settings,
  UserCheck,
} from 'lucide-react';
import {
  getNavigationForPermissions,
  getQuickActionsForRole,
  PREVIEWABLE_ROLES,
  ROLE_META,
} from '../../config/navigation';
import { useAuth } from '../../context/AuthContext';
import { IS_DEV_PREVIEW_ENABLED, useDevPreview } from '../../context/DevPreviewContext';
import { useWorkspaceIdentity } from '../../hooks/useWorkspaceIdentity';
import { cn } from '../../lib/cn';
import { dropdownVariants, FAST_TRANSITION } from '../../lib/motion';
import {
  getPushSubscriptionStatus,
  subscribeUserToPush,
  unsubscribeUserFromPush,
  type PushSubscriptionStatus,
} from '../../lib/pushNotifications';
import type { NavRouteId } from '../../types/dashboard';
import { Badge } from '../ui/Badge';
import { ThemeToggle } from '../ui/ThemeToggle';
import { Tooltip } from '../ui/Tooltip';

interface TopNavProps {
  activeRoute: NavRouteId;
  onNavigate: (route: NavRouteId) => void;
  onOpenMobileSidebar: () => void;
}

export function TopNav({
  activeRoute,
  onNavigate,
  onOpenMobileSidebar,
}: TopNavProps) {
  const {
    profile,
    school,
    signOut,
    notifications,
    unreadNotificationCount,
    markAllNotificationsRead,
    markNotificationRead,
  } = useAuth();
  const { previewRole, setPreviewRole, exitPreview } = useDevPreview();
  const { activeRole, permissions, isAuthenticated, isPreviewActive } =
    useWorkspaceIdentity();

  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [pushStatus, setPushStatus] = useState<PushSubscriptionStatus>({
    supported: true,
    permission: 'default',
    isSubscribed: false,
    hasVapidKey: false,
    endpoint: null,
  });
  const [pushBusy, setPushBusy] = useState(false);
  const [pushNotice, setPushNotice] = useState<string | null>(null);

  const searchRef = useRef<HTMLDivElement>(null);
  const notificationsRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const navItems = useMemo(
    () => getNavigationForPermissions(permissions),
    [permissions],
  );
  const quickActions = useMemo(
    () => getQuickActionsForRole(activeRole, permissions.canAccessGrievances),
    [activeRole, permissions.canAccessGrievances],
  );
  const currentItem =
    navItems.find((item) => item.id === activeRoute) ?? navItems[0];
  const roleMeta = ROLE_META[activeRole];

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matchedRoutes = navItems
      .filter(
        (item) =>
          !q ||
          item.label.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q),
      )
      .map((item) => ({
        key: `route-${item.id}`,
        title: item.label,
        subtitle: item.description,
        targetRoute: item.id,
        kind: 'Page' as const,
      }));

    const matchedActions = quickActions
      .filter(
        (action) =>
          !q ||
          action.label.toLowerCase().includes(q) ||
          action.description.toLowerCase().includes(q),
      )
      .map((action) => ({
        key: `action-${action.id}`,
        title: action.label,
        subtitle: action.description,
        targetRoute: action.targetRoute,
        kind: 'Quick action' as const,
      }));

    return [...matchedRoutes, ...matchedActions].slice(0, 6);
  }, [navItems, quickActions, searchQuery]);

  useEffect(() => {
    if (!isNotificationsOpen) return;
    let active = true;
    void getPushSubscriptionStatus().then((status) => {
      if (active) setPushStatus(status);
    });
    return () => {
      active = false;
    };
  }, [isNotificationsOpen]);

  const handleToggleHeaderPush = async () => {
    if (!isAuthenticated || !profile?.id || pushBusy) return;
    setPushBusy(true);
    setPushNotice(null);
    const result = pushStatus.isSubscribed
      ? await unsubscribeUserFromPush(profile.id)
      : await subscribeUserToPush(profile.id);
    const latest = await getPushSubscriptionStatus();
    setPushStatus(latest);
    setPushBusy(false);
    if (!result.ok) {
      setPushNotice(result.message);
    }
  };

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (searchRef.current && !searchRef.current.contains(target)) {
        setIsSearchOpen(false);
      }
      if (notificationsRef.current && !notificationsRef.current.contains(target)) {
        setIsNotificationsOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(target)) {
        setIsProfileMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchInputRef.current?.focus();
        setIsSearchOpen(true);
      }
      if (event.key === 'Escape') {
        setIsSearchOpen(false);
        setIsNotificationsOpen(false);
        setIsProfileMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const displayName =
    profile?.full_name?.trim() || profile?.email || `${roleMeta.label} Preview`;

  return (
    <header className="sticky top-0 z-20 border-b border-zinc-200/80 bg-white/85 pt-[env(safe-area-inset-top)] backdrop-blur-md print:hidden dark:border-white/[0.07] dark:bg-[#09090B]/80">
      <div className="flex h-14 items-center justify-between gap-2 px-3 sm:gap-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            aria-label="Open navigation menu"
            className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-zinc-200/85 bg-white text-zinc-600 transition-colors hover:bg-zinc-50 lg:hidden lg:h-8 lg:w-8 dark:border-white/[0.08] dark:bg-[#111113] dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
          </button>

          <div className="flex min-w-0 items-center gap-2.5">
            <motion.h1
              key={currentItem?.id ?? 'dashboard'}
              initial={{ opacity: 0, y: 2 }}
              animate={{ opacity: 1, y: 0 }}
              transition={FAST_TRANSITION}
              className="truncate text-sm font-semibold tracking-[-0.02em] text-zinc-900 sm:text-base dark:text-[#FAFAFA]"
            >
              {currentItem?.label ?? 'Dashboard'}
            </motion.h1>

            <span className="hidden text-zinc-300 sm:inline dark:text-zinc-700">/</span>

            <span className="hidden truncate font-mono text-xs text-zinc-500 sm:inline dark:text-[#A1A1AA]">
              {school?.school_code ?? 'STANDCORE'}
            </span>

            {IS_DEV_PREVIEW_ENABLED && isPreviewActive && (
              <Badge variant="amber" className="hidden sm:inline-flex">
                Preview: {roleMeta.shortLabel}
              </Badge>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Search */}
          <div ref={searchRef} className="relative hidden md:block">
            <div className="relative flex items-center">
              <Search
                className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-zinc-400 dark:text-zinc-500"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onFocus={() => setIsSearchOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setIsSearchOpen(true);
                }}
                placeholder="Search…"
                aria-label="Search workspace"
                className="h-8 w-48 rounded-lg border border-zinc-200/90 bg-zinc-50/90 pl-8 pr-10 text-xs text-zinc-900 placeholder:text-zinc-400 transition-[width,border-color,background-color] duration-150 focus:w-64 focus:border-zinc-400 focus:bg-white focus:outline-none dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-[#FAFAFA] dark:placeholder:text-zinc-500 dark:focus:border-white/[0.16] dark:focus:bg-[#111113]"
              />
              <kbd className="pointer-events-none absolute right-1.5 hidden rounded border border-zinc-200 bg-white px-1 py-0.5 font-mono text-[10px] text-zinc-400 lg:inline dark:border-white/[0.08] dark:bg-[#18181B] dark:text-zinc-500">
                ⌘K
              </kbd>
            </div>

            <AnimatePresence>
              {isSearchOpen && (
                <motion.div
                  variants={dropdownVariants}
                  initial="hidden"
                  animate="visible"
                  exit="exit"
                  className="absolute right-0 mt-1.5 w-80 origin-top-right rounded-xl border border-zinc-200/90 bg-white/95 p-1.5 shadow-2xl backdrop-blur-md dark:border-white/[0.09] dark:bg-[#111113]/95"
                >
                  <div className="px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                    Jump to &middot; {roleMeta.label}
                  </div>
                  {searchResults.length === 0 ? (
                    <p className="px-2 py-3 text-xs text-zinc-500 dark:text-[#A1A1AA]">
                      No results for &ldquo;{searchQuery}&rdquo;.
                    </p>
                  ) : (
                    <ul className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                      {searchResults.map((result) => (
                        <li key={result.key}>
                          <button
                            type="button"
                            onClick={() => {
                              onNavigate(result.targetRoute);
                              setSearchQuery('');
                              setIsSearchOpen(false);
                            }}
                            className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-sm px-2 py-2 text-left transition-colors hover:bg-zinc-50 dark:hover:bg-[#18181B]"
                          >
                            <div className="min-w-0">
                              <div className="truncate text-xs font-medium text-zinc-900 dark:text-[#FAFAFA]">
                                {result.title}
                              </div>
                              <div className="truncate text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                                {result.subtitle}
                              </div>
                            </div>
                            <span className="shrink-0 font-mono text-[10px] text-zinc-400 dark:text-zinc-500">
                              {result.kind}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Notifications */}
          <div ref={notificationsRef} className="relative">
            <Tooltip content="Notifications" side="bottom" disabled={isNotificationsOpen}>
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                transition={FAST_TRANSITION}
                onClick={() => {
                  setIsNotificationsOpen((prev) => !prev);
                  setIsProfileMenuOpen(false);
                }}
                aria-label="Notifications"
                aria-expanded={isNotificationsOpen}
                className="relative inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-600 transition-colors hover:bg-zinc-50 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 lg:h-8 lg:w-8 dark:border-[#27272A] dark:bg-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#18181B] dark:hover:text-[#FAFAFA]"
              >
                <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                <AnimatePresence>
                  {unreadNotificationCount > 0 && (
                    <motion.span
                      key={unreadNotificationCount}
                      initial={{ scale: 0.6, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.6, opacity: 0 }}
                      transition={FAST_TRANSITION}
                      className="absolute top-1.5 right-1.5 flex h-1.5 w-1.5"
                    >
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    </motion.span>
                  )}
                </AnimatePresence>
              </motion.button>
            </Tooltip>

            <AnimatePresence>
              {isNotificationsOpen && (
                <motion.div
                  variants={dropdownVariants}
                  initial="hidden"
                  animate="visible"
                  exit="exit"
                  className="absolute right-0 mt-1.5 w-80 max-w-[calc(100vw-1.5rem)] origin-top-right rounded-xl border border-zinc-200/90 bg-white/95 shadow-2xl backdrop-blur-md dark:border-white/[0.09] dark:bg-[#111113]/95"
                >
                  <div className="flex items-center justify-between border-b border-zinc-200/80 px-3 py-2 dark:border-white/[0.07]">
                    <span className="text-xs font-medium text-zinc-900 dark:text-[#FAFAFA]">
                      Notifications
                    </span>
                    {notifications.length > 0 && (
                      <button
                        type="button"
                        onClick={markAllNotificationsRead}
                        className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-emerald-600 hover:text-emerald-500 dark:text-emerald-400"
                      >
                        <CheckCheck className="h-3 w-3" aria-hidden="true" />
                        Mark read
                      </button>
                    )}
                  </div>

                  <div className="max-h-72 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="px-3 py-6 text-center text-xs text-zinc-500 dark:text-[#A1A1AA]">
                        No notifications.
                      </p>
                    ) : (
                      <ul className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                        {notifications.map((item, idx) => (
                          <motion.li
                            key={item.id}
                            initial={{ opacity: 0, y: 3 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.16, delay: idx * 0.03 }}
                          >
                            <button
                              type="button"
                              onClick={() => markNotificationRead(item.id)}
                              className={cn(
                                'w-full cursor-pointer px-3 py-2.5 text-left transition-colors hover:bg-zinc-50 dark:hover:bg-[#18181B]',
                                !item.read && 'bg-emerald-500/5',
                              )}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-900 dark:text-[#FAFAFA]">
                                  {!item.read && (
                                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                                  )}
                                  {item.title}
                                </span>
                                <span className="font-mono text-[10px] text-zinc-400">
                                  {item.timestamp}
                                </span>
                              </div>
                              <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                                {item.message}
                              </p>
                            </button>
                          </motion.li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="space-y-1 border-t border-zinc-200 px-3 py-2 dark:border-[#27272A]">
                    <button
                      type="button"
                      onClick={() => void handleToggleHeaderPush()}
                      disabled={
                        pushBusy ||
                        !isAuthenticated ||
                        !pushStatus.supported ||
                        pushStatus.permission === 'denied'
                      }
                      className="flex min-h-11 w-full cursor-pointer items-center justify-between rounded-sm px-2 py-1.5 text-left text-[11px] font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50 lg:min-h-0 dark:text-zinc-300 dark:hover:bg-[#18181B]"
                    >
                      <span>
                        {!pushStatus.supported
                          ? 'Push alerts unsupported'
                          : pushStatus.permission === 'denied'
                            ? 'Push alerts blocked in browser'
                            : pushStatus.isSubscribed
                              ? 'Push notifications'
                              : 'Enable Push Alerts'}
                      </span>
                      <span className="text-[10px] font-medium text-zinc-400">
                        {pushBusy
                          ? 'Saving…'
                          : pushStatus.isSubscribed
                            ? 'Enabled'
                            : 'Off'}
                      </span>
                    </button>
                    {pushNotice && (
                      <p className="px-2 text-[10px] text-rose-600 dark:text-rose-400">
                        {pushNotice}
                      </p>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <ThemeToggle compact />

          {/* Profile Menu */}
          <div ref={profileRef} className="relative">
            <motion.button
              type="button"
              whileTap={{ scale: 0.98 }}
              transition={FAST_TRANSITION}
              onClick={() => {
                setIsProfileMenuOpen((prev) => !prev);
                setIsNotificationsOpen(false);
              }}
              aria-expanded={isProfileMenuOpen}
              aria-label="User profile menu"
              className="inline-flex h-11 min-w-11 cursor-pointer items-center justify-center gap-2 rounded-md border border-zinc-200 bg-white px-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 lg:h-8 lg:min-w-0 dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA] dark:hover:bg-[#18181B]"
            >
              <span className="flex h-5 w-5 items-center justify-center rounded-sm bg-zinc-900 font-mono text-[10px] font-semibold text-white dark:bg-[#18181B] dark:text-[#FAFAFA]">
                {roleMeta.shortLabel.slice(0, 2).toUpperCase()}
              </span>
              <span className="hidden max-w-28 truncate sm:inline">
                {displayName}
              </span>
              <ChevronDown
                className={cn(
                  'h-3.5 w-3.5 text-zinc-400 transition-transform duration-150',
                  isProfileMenuOpen && 'rotate-180',
                )}
                aria-hidden="true"
              />
            </motion.button>

            <AnimatePresence>
              {isProfileMenuOpen && (
                <motion.div
                  variants={dropdownVariants}
                  initial="hidden"
                  animate="visible"
                  exit="exit"
                  className="absolute right-0 mt-1.5 w-64 max-w-[calc(100vw-1.5rem)] origin-top-right rounded-xl border border-zinc-200/90 bg-white/95 p-1.5 shadow-2xl backdrop-blur-md dark:border-white/[0.09] dark:bg-[#111113]/95"
                >
                  <div className="border-b border-zinc-200/80 px-2.5 py-2 dark:border-white/[0.07]">
                    <div className="truncate text-xs font-medium text-zinc-900 dark:text-[#FAFAFA]">
                      {displayName}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-zinc-500 dark:text-[#A1A1AA]">
                      <span>{roleMeta.label}</span>
                      {(school?.school_code || !isAuthenticated) && (
                        <>
                          <span>&middot;</span>
                          <span className="font-mono">
                            {isAuthenticated ? (school?.school_code ?? 'Campus') : 'Preview'}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {IS_DEV_PREVIEW_ENABLED && isPreviewActive && (
                    <div className="border-b border-zinc-200 px-1.5 py-1.5 dark:border-[#27272A]">
                      <div className="px-1 pb-1 font-mono text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                        Role Preview
                      </div>
                      <div className="space-y-0.5">
                        {PREVIEWABLE_ROLES.map((roleOption) => {
                          const isSelected = previewRole === roleOption;
                          return (
                            <button
                              key={roleOption}
                              type="button"
                              onClick={() => {
                                setPreviewRole(roleOption);
                                setIsProfileMenuOpen(false);
                              }}
                              className={cn(
                                'flex w-full cursor-pointer items-center justify-between rounded-sm px-2 py-1 text-xs transition-colors',
                                isSelected
                                  ? 'bg-zinc-100 font-medium text-zinc-900 dark:bg-[#18181B] dark:text-[#FAFAFA]'
                                  : 'text-zinc-600 hover:bg-zinc-50 dark:text-[#A1A1AA] dark:hover:bg-[#18181B]',
                              )}
                            >
                              <span>{ROLE_META[roleOption].label}</span>
                              {isSelected && (
                                <UserCheck className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="space-y-0.5 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate('settings');
                        setIsProfileMenuOpen(false);
                      }}
                      className="flex w-full cursor-pointer items-center gap-2 rounded-sm px-2.5 py-1.5 text-xs text-zinc-700 transition-colors hover:bg-zinc-50 dark:text-[#FAFAFA] dark:hover:bg-[#18181B]"
                    >
                      <Settings className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                      <span>Account &amp; Settings</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        if (isAuthenticated) {
                          void signOut();
                        } else {
                          exitPreview();
                        }
                      }}
                      className="flex w-full cursor-pointer items-center gap-2 rounded-sm px-2.5 py-1.5 text-xs text-rose-600 transition-colors hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10"
                    >
                      <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{isAuthenticated ? 'Sign Out' : 'Exit Dev Preview'}</span>
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </header>
  );
}
