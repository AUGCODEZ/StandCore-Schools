import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  ArrowUpRight,
  Bot,
  CalendarDays,
  Lock,
  Megaphone,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { getQuickActionsForRole } from '../../config/navigation';
import { useAuth } from '../../context/AuthContext';
import { useWorkspaceIdentity } from '../../hooks/useWorkspaceIdentity';
import { FAST_TRANSITION } from '../../lib/motion';
import {
  listGrievancesForRole,
  subscribeDemoGrievances,
  type RecentActivityEntry,
} from '../../services';
import type { NavRouteId } from '../../types/dashboard';
import type { Announcement, SchoolEvent } from '../../types/database';
import { MiniBarChart, type BarSeriesItem } from '../ui/MiniBarChart';

function formatCompactDate(isoString: string): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

interface WidgetNavigationProps {
  onNavigate: (route: NavRouteId) => void;
}

export function QuickActionsBar({ onNavigate }: WidgetNavigationProps) {
  const { activeRole, permissions } = useWorkspaceIdentity();
  const actions = getQuickActionsForRole(
    activeRole,
    permissions.canAccessGrievances,
  );

  return (
    <div className="grid grid-cols-1 divide-y divide-zinc-200/80 overflow-hidden rounded-xl border border-zinc-200/85 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.03)] sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4 dark:divide-white/[0.06] dark:border-white/[0.08] dark:bg-[#111113] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]">
      {actions.map((action) => (
        <motion.button
          key={action.id}
          type="button"
          whileTap={{ scale: 0.995 }}
          transition={FAST_TRANSITION}
          onClick={() => onNavigate(action.targetRoute)}
          className="group flex min-h-11 cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500 lg:min-h-0 dark:hover:bg-white/[0.03]"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-900 dark:text-[#FAFAFA]">
              {action.accent && (
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500"
                />
              )}
              <span className="truncate">{action.label}</span>
            </div>
            <p className="mt-0.5 truncate text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
              {action.description}
            </p>
          </div>
          <ArrowUpRight
            className="h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-zinc-700 dark:text-zinc-500 dark:group-hover:text-[#FAFAFA]"
            aria-hidden="true"
          />
        </motion.button>
      ))}
    </div>
  );
}

export function GrievanceStatusCard({
  onNavigate,
  variant,
}: WidgetNavigationProps & {
  variant: 'student' | 'admin' | 'principal' | 'counsellor';
}) {
  const { user, school } = useAuth();
  const {
    activeRole,
    permissions,
    isPreviewActive,
    isGuestMode,
    canMutateRealData,
  } = useWorkspaceIdentity();
  const hasPermission =
    variant === 'student' ? true : permissions.canAccessGrievances;

  const [counts, setCounts] = useState({
    submitted: 0,
    inProgress: 0,
    resolved: 0,
  });

  useEffect(() => {
    if (!hasPermission) return;
    if (isGuestMode) {
      setCounts({ submitted: 0, inProgress: 0, resolved: 0 });
      return;
    }
    const useDemoFallback = !canMutateRealData && isPreviewActive;
    let cancelled = false;

    const load = () => {
      void listGrievancesForRole({
        role: activeRole,
        canAccessGrievances: permissions.canAccessGrievances,
        userId: user?.id ?? null,
        schoolId: school?.id ?? null,
        useDemoFallback,
      }).then((res) => {
        if (cancelled || res.error) return;
        let submitted = 0;
        let inProgress = 0;
        let resolved = 0;
        for (const { grievance } of res.data) {
          if (grievance.status === 'submitted') submitted += 1;
          else if (grievance.status === 'in_progress') inProgress += 1;
          else if (grievance.status === 'resolved') resolved += 1;
        }
        setCounts({ submitted, inProgress, resolved });
      });
    };

    load();
    if (!useDemoFallback) {
      return () => {
        cancelled = true;
      };
    }

    const unsub = subscribeDemoGrievances(load);
    return () => {
      cancelled = true;
      unsub();
    };
  }, [
    hasPermission,
    activeRole,
    permissions.canAccessGrievances,
    user?.id,
    school?.id,
    canMutateRealData,
    isPreviewActive,
  ]);

  const titles: Record<typeof variant, string> = {
    student: 'My Grievances',
    admin: 'Grievance Queue',
    principal: 'Grievance Oversight',
    counsellor: 'Assigned Cases',
  };

  const series: BarSeriesItem[] = [
    { label: 'Submitted', value: counts.submitted, tone: 'sky' },
    { label: 'In Progress', value: counts.inProgress, tone: 'amber' },
    { label: 'Resolved', value: counts.resolved, tone: 'emerald' },
  ];

  return (
    <div className="overflow-hidden rounded-xl border border-zinc-200/85 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.03)] dark:border-white/[0.08] dark:bg-[#111113] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]">
      <div className="flex items-center justify-between border-b border-zinc-200/80 px-4 py-2.5 dark:border-white/[0.07]">
        <div className="flex items-center gap-2">
          <ShieldAlert
            className="h-3.5 w-3.5 text-zinc-400 dark:text-zinc-500"
            aria-hidden="true"
          />
          <h3 className="text-xs font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
            {titles[variant]}
          </h3>
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 dark:text-[#A1A1AA]">
          <Lock className="h-3 w-3" aria-hidden="true" />
          {hasPermission ? 'Private' : 'Restricted'}
        </span>
      </div>

      <div className="p-4">
        {hasPermission ? (
          <MiniBarChart
            items={series}
            emptyCaption="No grievance records filed yet."
          />
        ) : (
          <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
            Requires grievance access enabled on your profile.
          </p>
        )}
      </div>

      {hasPermission && (
        <div className="flex items-center justify-between border-t border-zinc-200/80 px-4 py-2 text-xs dark:border-white/[0.07]">
          <span className="text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
            {variant === 'student' ? 'Private to you & support staff' : 'Visible to support leadership'}
          </span>
          <button
            type="button"
            onClick={() => onNavigate('grievances')}
            className="cursor-pointer text-[11px] font-medium text-emerald-600 transition-colors hover:text-emerald-500 dark:text-emerald-400"
          >
            Open &rarr;
          </button>
        </div>
      )}
    </div>
  );
}

interface AnnouncementsCardProps extends WidgetNavigationProps {
  notices?: Announcement[];
}

export function AnnouncementsCard({
  onNavigate,
  notices = [],
}: AnnouncementsCardProps) {
  return (
    <div className="overflow-hidden rounded-xl border border-zinc-200/85 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.03)] dark:border-white/[0.08] dark:bg-[#111113] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]">
      <div className="flex items-center justify-between border-b border-zinc-200/80 px-4 py-2.5 dark:border-white/[0.07]">
        <div className="flex items-center gap-2">
          <Megaphone
            className="h-3.5 w-3.5 text-zinc-400 dark:text-zinc-500"
            aria-hidden="true"
          />
          <h3 className="text-xs font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
            Announcements
          </h3>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('announcements')}
          className="cursor-pointer text-[11px] font-medium text-zinc-500 transition-colors hover:text-zinc-900 dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
        >
          View all &rarr;
        </button>
      </div>

      {notices.length === 0 ? (
        <div className="px-4 py-4 text-xs text-zinc-500 dark:text-[#A1A1AA]">
          No school notices posted yet.
        </div>
      ) : (
        <div className="divide-y divide-zinc-200/75 dark:divide-white/[0.06]">
          {notices.slice(0, 3).map((notice) => (
            <button
              key={notice.id}
              type="button"
              onClick={() => onNavigate('announcements')}
              className="flex w-full cursor-pointer items-start justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-zinc-50 dark:hover:bg-[#18181B]"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[10px] uppercase text-emerald-600 dark:text-emerald-400">
                    {notice.category}
                  </span>
                  {notice.is_pinned && (
                    <span className="font-mono text-[10px] uppercase text-amber-500">
                      Pinned
                    </span>
                  )}
                </div>
                <p className="mt-0.5 truncate break-words text-xs font-medium text-zinc-900 [overflow-wrap:anywhere] dark:text-[#FAFAFA]">
                  {notice.title}
                </p>
              </div>
              <span className="shrink-0 font-mono text-[10px] text-zinc-400 dark:text-zinc-500">
                {formatCompactDate(notice.created_at)}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface UpcomingEventsCardProps extends WidgetNavigationProps {
  events?: SchoolEvent[];
}

export function UpcomingEventsCard({
  onNavigate,
  events = [],
}: UpcomingEventsCardProps) {
  return (
    <div className="overflow-hidden rounded-xl border border-zinc-200/85 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.03)] dark:border-white/[0.08] dark:bg-[#111113] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]">
      <div className="flex items-center justify-between border-b border-zinc-200/80 px-4 py-2.5 dark:border-white/[0.07]">
        <div className="flex items-center gap-2">
          <CalendarDays
            className="h-3.5 w-3.5 text-zinc-400 dark:text-zinc-500"
            aria-hidden="true"
          />
          <h3 className="text-xs font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
            Upcoming Events
          </h3>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('events')}
          className="cursor-pointer text-[11px] font-medium text-zinc-500 transition-colors hover:text-zinc-900 dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
        >
          Calendar &rarr;
        </button>
      </div>

      {events.length === 0 ? (
        <div className="px-4 py-4 text-xs text-zinc-500 dark:text-[#A1A1AA]">
          No upcoming school events scheduled.
        </div>
      ) : (
        <div className="divide-y divide-zinc-200/75 dark:divide-white/[0.06]">
          {events.slice(0, 3).map((evt) => (
            <button
              key={evt.id}
              type="button"
              onClick={() => onNavigate('events')}
              className="flex w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-zinc-50 dark:hover:bg-[#18181B]"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate break-words text-xs font-medium text-zinc-900 [overflow-wrap:anywhere] dark:text-[#FAFAFA]">
                  {evt.title}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                  {formatCompactDate(evt.starts_at)}
                  {evt.location ? ` - ${evt.location}` : ''}
                </p>
              </div>
              <span className="shrink-0 font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                {evt.rsvp_count} RSVPs
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

interface RecentActivityCardProps {
  activities?: RecentActivityEntry[];
}

export function RecentActivityCard({
  activities = [],
}: RecentActivityCardProps) {
  return (
    <div className="overflow-hidden rounded-xl border border-zinc-200/85 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.03)] dark:border-white/[0.08] dark:bg-[#111113] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]">
      <div className="flex items-center justify-between border-b border-zinc-200/80 px-4 py-2.5 dark:border-white/[0.07]">
        <div className="flex items-center gap-2">
          <Activity
            className="h-3.5 w-3.5 text-zinc-400 dark:text-zinc-500"
            aria-hidden="true"
          />
          <h3 className="text-xs font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
            Recent Activity
          </h3>
        </div>
      </div>

      {activities.length === 0 ? (
        <div className="px-4 py-4 text-xs text-zinc-500 dark:text-[#A1A1AA]">
          No recent activity recorded.
        </div>
      ) : (
        <div className="divide-y divide-zinc-200/75 dark:divide-white/[0.06]">
          {activities.slice(0, 5).map((item) => (
            <div
              key={item.id}
              className="flex items-start justify-between gap-2 px-3.5 py-2.5"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate break-words text-xs font-medium text-zinc-900 [overflow-wrap:anywhere] dark:text-[#FAFAFA]">
                  {item.title}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                  {item.subtitle}
                </p>
              </div>
              <span className="shrink-0 font-mono text-[10px] text-zinc-400 dark:text-zinc-500">
                {formatCompactDate(item.createdAt)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface CommunityActivityCardProps extends WidgetNavigationProps {
  discussions?: number;
  pollVotes?: number;
  clubPosts?: number;
}

export function CommunityActivityCard({
  onNavigate,
  discussions = 0,
  pollVotes = 0,
  clubPosts = 0,
}: CommunityActivityCardProps) {
  const activitySeries: BarSeriesItem[] = [
    { label: 'Discussions', value: discussions, tone: 'emerald' },
    { label: 'Poll Votes', value: pollVotes, tone: 'sky' },
    { label: 'Club Posts', value: clubPosts, tone: 'slate' },
  ];

  return (
    <div className="overflow-hidden rounded-xl border border-zinc-200/85 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.03)] dark:border-white/[0.08] dark:bg-[#111113] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]">
      <div className="flex items-center justify-between border-b border-zinc-200/80 px-4 py-2.5 dark:border-white/[0.07]">
        <div className="flex items-center gap-2">
          <Users
            className="h-3.5 w-3.5 text-zinc-400 dark:text-zinc-500"
            aria-hidden="true"
          />
          <h3 className="text-xs font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
            Community Activity
          </h3>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('community')}
          className="cursor-pointer text-[11px] font-medium text-zinc-500 transition-colors hover:text-zinc-900 dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
        >
          Channels &rarr;
        </button>
      </div>

      <div className="p-4">
        <MiniBarChart
          items={activitySeries}
          emptyCaption="No community posts yet."
        />
      </div>
    </div>
  );
}

export function RelayAiSpotlightCard({ onNavigate }: WidgetNavigationProps) {
  const { activeRole } = useWorkspaceIdentity();
  const promptHint: Record<string, string> = {
    student: 'Ask about school policies, deadlines, or grievance steps.',
    teacher: 'Draft class notices, parent updates, or feedback polls.',
    administrator: 'Prepare operational checklists and school bulletins.',
    principal: 'Draft school-wide communications and term memos.',
    counsellor: 'Draft student check-in notes and support guides.',
  };

  return (
    <div className="overflow-hidden rounded-xl border border-zinc-200/85 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.03)] dark:border-white/[0.08] dark:bg-[#111113] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]">
      <div className="flex items-center justify-between border-b border-zinc-200/80 px-4 py-2.5 dark:border-white/[0.07]">
        <div className="flex items-center gap-2">
          <Bot
            className="h-3.5 w-3.5 text-zinc-400 dark:text-zinc-500"
            aria-hidden="true"
          />
          <h3 className="text-xs font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
            Relay AI
          </h3>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('relay-ai')}
          className="cursor-pointer text-[11px] font-medium text-emerald-600 transition-colors hover:text-emerald-500 dark:text-emerald-400"
        >
          Open &rarr;
        </button>
      </div>

      <div className="px-4 py-3 text-xs leading-relaxed text-zinc-500 dark:text-[#A1A1AA]">
        {promptHint[activeRole] ?? promptHint.student}
      </div>
    </div>
  );
}
