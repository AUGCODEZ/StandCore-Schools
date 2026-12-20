import { useMemo } from 'react';
import { motion } from 'framer-motion';
import {
  Bot,
  Building2,
  Home,
  Megaphone,
  MessageSquare,
  MessageSquarePlus,
  PlusSquare,
  ShieldAlert,
  type LucideIcon,
} from 'lucide-react';
import { canAccessRoute } from '../../config/permissions';
import { useWorkspaceIdentity } from '../../hooks/useWorkspaceIdentity';
import { cn } from '../../lib/cn';
import { INDICATOR_SPRING } from '../../lib/motion';
import type { NavRouteId } from '../../types/dashboard';

let pendingNewPostIntent = false;

export function triggerCommunityNewPost(): void {
  pendingNewPostIntent = true;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('standcore:new-post'));
  }
}

export function consumeCommunityNewPostIntent(): boolean {
  if (!pendingNewPostIntent) return false;
  pendingNewPostIntent = false;
  return true;
}

interface MobileBottomNavProps {
  activeRoute: NavRouteId;
  onNavigate: (route: NavRouteId) => void;
}

interface MobileActionItem {
  id: string;
  label: string;
  targetRoute: NavRouteId;
  Icon: LucideIcon;
  isAction?: boolean;
}

/**
 * Sticky bottom navigation bar shown exclusively on phones (`< md`).
 * Enforces minimum 44x44px touch targets, permission-aware routes, and
 * safe-area bottom inset padding.
 */
export function MobileBottomNav({
  activeRoute,
  onNavigate,
}: MobileBottomNavProps) {
  const { permissions, isGuestMode, canMutateRealData } = useWorkspaceIdentity();

  const items = useMemo<MobileActionItem[]>(() => {
    const feedRoute: NavRouteId = canAccessRoute('community', permissions)
      ? 'community'
      : canAccessRoute('schools', permissions)
        ? 'schools'
        : 'announcements';

    const secondaryRoute: NavRouteId = canAccessRoute('grievances', permissions)
      ? 'grievances'
      : canAccessRoute('announcements', permissions)
        ? 'announcements'
        : canAccessRoute('platform-insights', permissions)
          ? 'platform-insights'
          : 'feedback';

    const secondaryLabel =
      secondaryRoute === 'grievances'
        ? 'Grievances'
        : secondaryRoute === 'announcements'
          ? 'Notices'
          : secondaryRoute === 'platform-insights'
            ? 'Insights'
            : 'Feedback';

    const SecondaryIcon =
      secondaryRoute === 'grievances'
        ? ShieldAlert
        : secondaryRoute === 'announcements'
          ? Megaphone
          : MessageSquarePlus;

    const relayRoute: NavRouteId = canAccessRoute('relay-ai', permissions)
      ? 'relay-ai'
      : canAccessRoute('schools', permissions)
        ? 'schools'
        : 'feedback';

    const relayLabel =
      relayRoute === 'relay-ai'
        ? 'Relay AI'
        : relayRoute === 'schools'
          ? 'Schools'
          : 'Feedback';

    const RelayIcon = relayRoute === 'schools' ? Building2 : Bot;

    const composeRoute: NavRouteId = canAccessRoute('community', permissions)
      ? 'community'
      : canAccessRoute('feedback', permissions)
        ? 'feedback'
        : 'dashboard';

    return [
      {
        id: 'home',
        label: 'Home',
        targetRoute: 'dashboard',
        Icon: Home,
      },
      {
        id: 'feed',
        label: feedRoute === 'community' ? 'Feed' : 'Directory',
        targetRoute: feedRoute,
        Icon: feedRoute === 'community' ? MessageSquare : Building2,
      },
      {
        id: 'secondary',
        label: secondaryLabel,
        targetRoute: secondaryRoute,
        Icon: SecondaryIcon,
      },
      {
        id: 'relay',
        label: relayLabel,
        targetRoute: relayRoute,
        Icon: RelayIcon,
      },
      {
        id: 'new-post',
        label: 'New Post',
        targetRoute: composeRoute,
        Icon: PlusSquare,
        isAction: true,
      },
    ];
  }, [permissions]);

  const handlePress = (item: MobileActionItem) => {
    if (item.isAction) {
      if (item.targetRoute === 'community' && canMutateRealData && !isGuestMode) {
        triggerCommunityNewPost();
      }
      onNavigate(item.targetRoute);
      return;
    }
    onNavigate(item.targetRoute);
  };

  return (
    <nav
      aria-label="Mobile quick navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-zinc-200/90 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden print:hidden dark:border-[#27272A] dark:bg-[#09090B]/95"
    >
      <div className="grid grid-cols-5 items-stretch px-1 py-1">
        {items.map((item) => {
          const isActive = !item.isAction && activeRoute === item.targetRoute;
          const Icon = item.Icon;
          return (
            <motion.button
              key={item.id}
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => handlePress(item)}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'relative flex min-h-11 min-w-11 cursor-pointer flex-col items-center justify-center rounded-lg px-1 py-1.5 text-[10px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500',
                item.isAction
                  ? 'text-emerald-600 hover:bg-emerald-500/10 dark:text-emerald-400'
                  : isActive
                    ? 'text-zinc-900 dark:text-[#FAFAFA]'
                    : 'text-zinc-500 hover:text-zinc-900 dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]',
              )}
            >
              {isActive && (
                <motion.span
                  layoutId="mobile-bottom-nav-active"
                  transition={INDICATOR_SPRING}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-lg bg-zinc-100 dark:bg-[#18181B]"
                >
                  <span className="absolute top-0 right-3 left-3 h-0.5 rounded-b bg-emerald-500" />
                </motion.span>
              )}

              <span className="relative z-10 flex flex-col items-center justify-center gap-0.5">
                <Icon
                  className={cn(
                    'h-[18px] w-[18px] shrink-0',
                    isActive && 'text-emerald-600 dark:text-emerald-400',
                  )}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </span>
            </motion.button>
          );
        })}
      </div>
    </nav>
  );
}
