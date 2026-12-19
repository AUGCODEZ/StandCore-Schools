import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bot,
  Building2,
  Compass,
  Eye,
  Globe,
  Laptop,
  Lock,
  LogIn,
  MessageSquare,
  RefreshCw,
  Repeat,
  ShieldAlert,
  Smartphone,
  Tablet,
  UserPlus,
  Users,
} from 'lucide-react';
import { useWorkspaceIdentity } from '../hooks/useWorkspaceIdentity';
import { cn } from '../lib/cn';
import {
  fetchPlatformInsightsSummary,
  fetchPlatformSchoolActivity,
  subscribeToPlatformInsightsUpdates,
  type PlatformInsightsConnectionStatus,
} from '../services';
import type {
  AnalyticsDeviceType,
  AnalyticsEventType,
  AnalyticsTimeframeDays,
  PlatformInsightsSummary,
  PlatformRecentAnalyticsEvent,
  PlatformSchoolActivityPayload,
} from '../types/database';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyModuleState } from '../components/ui/EmptyModuleState';
import { PlatformInsightsSkeleton } from '../components/ui/Skeleton';
import { StatCard } from '../components/ui/StatCard';

const TIMEFRAME_OPTIONS: ReadonlyArray<{
  days: AnalyticsTimeframeDays;
  label: string;
}> = [
  { days: 1, label: '24 Hours' },
  { days: 7, label: '7 Days' },
  { days: 30, label: '30 Days' },
];

const RECENT_EVENTS_LIMIT = 15;
const REALTIME_THROTTLE_MS = 4000;
const FALLBACK_POLL_INTERVAL_MS = 30_000;

export function dedupeAndCapRecentEvents(
  events: PlatformRecentAnalyticsEvent[],
  limit: number = RECENT_EVENTS_LIMIT,
): PlatformRecentAnalyticsEvent[] {
  const seen = new Set<string>();
  const result: PlatformRecentAnalyticsEvent[] = [];

  for (const event of events) {
    if (!event?.id || seen.has(event.id)) {
      continue;
    }
    seen.add(event.id);
    result.push(event);
    if (result.length >= limit) {
      break;
    }
  }

  return result;
}

export function formatEventFeedLabel(
  eventType: AnalyticsEventType,
  routePath: string,
): string {
  switch (eventType) {
    case 'page_view':
      return `Viewed ${routePath}`;
    case 'session_start':
      return `Session started at ${routePath}`;
    case 'community_thread_created':
      return 'Created community thread';
    case 'community_reply_created':
      return 'Posted community reply';
    case 'support_toggled':
      return 'Toggled thread support';
    case 'relay_ai_interaction':
      return 'Used Relay AI assistant';
    case 'grievance_submitted':
      return 'Submitted a campus grievance';
    case 'signup_completed':
      return 'Completed account registration';
    case 'login_completed':
      return 'Signed in to workspace';
    case 'guest_demo_session':
      return 'Started Guest Mode demo';
    default:
      return `${eventType} on ${routePath}`;
  }
}

export interface FeatureEngagementMetricRow {
  id:
    | 'relay_ai_interactions'
    | 'successful_signups'
    | 'successful_logins'
    | 'returning_sessions'
    | 'grievance_submissions'
    | 'guest_demo_sessions';
  label: string;
  count: number;
  context: string;
  barPct: number;
  tone: 'cyan' | 'emerald';
}

function formatRatioPct(numerator: number, denominator: number): number {
  if (denominator <= 0 || numerator <= 0) return 0;
  return Math.min(100, Math.round((numerator / denominator) * 100));
}

export function buildFeatureEngagementRows(
  summary: PlatformInsightsSummary | null,
): FeatureEngagementMetricRow[] {
  const uniqueSessions = summary?.unique_visitor_sessions ?? 0;
  const relayInteractions = summary?.relay_ai_interactions ?? 0;
  const relayViews = summary?.relay_ai_views ?? 0;
  const signups = summary?.successful_signups ?? 0;
  const logins = summary?.successful_logins ?? 0;
  const returningSessions = summary?.returning_sessions ?? 0;
  const grievanceSubmissions = summary?.grievance_submissions ?? 0;
  const guestDemoSessions = summary?.guest_demo_sessions ?? 0;

  const maxCount = Math.max(
    1,
    relayInteractions,
    signups,
    logins,
    returningSessions,
    grievanceSubmissions,
    guestDemoSessions,
  );

  const relayConversionPct = formatRatioPct(relayInteractions, relayViews);
  const signupRatePct = formatRatioPct(signups, uniqueSessions);
  const loginRatePct = formatRatioPct(logins, uniqueSessions);
  const returningRatePct = formatRatioPct(returningSessions, uniqueSessions);
  const guestRatePct = formatRatioPct(guestDemoSessions, uniqueSessions);

  return [
    {
      id: 'relay_ai_interactions',
      label: 'Relay AI Interactions',
      count: relayInteractions,
      context:
        relayViews > 0
          ? `${relayConversionPct}% of ${relayViews} /relay-ai views`
          : 'Prompts sent (zero prompt text logged)',
      barPct: relayInteractions > 0 ? Math.max(8, Math.round((relayInteractions / maxCount) * 100)) : 0,
      tone: 'cyan',
    },
    {
      id: 'successful_signups',
      label: 'Successful Sign-Ups',
      count: signups,
      context:
        uniqueSessions > 0
          ? `${signupRatePct}% visitor-to-signup rate`
          : 'Student & workspace registrations',
      barPct: signups > 0 ? Math.max(8, Math.round((signups / maxCount) * 100)) : 0,
      tone: 'emerald',
    },
    {
      id: 'successful_logins',
      label: 'Successful Logins',
      count: logins,
      context:
        uniqueSessions > 0
          ? `${loginRatePct}% across ${uniqueSessions} sessions`
          : 'Authenticated workspace sign-ins',
      barPct: logins > 0 ? Math.max(8, Math.round((logins / maxCount) * 100)) : 0,
      tone: 'emerald',
    },
    {
      id: 'returning_sessions',
      label: 'Returning Sessions',
      count: returningSessions,
      context:
        uniqueSessions > 0
          ? `${returningRatePct}% repeat browser sessions`
          : 'Multi-visit browser retention',
      barPct: returningSessions > 0 ? Math.max(8, Math.round((returningSessions / maxCount) * 100)) : 0,
      tone: 'cyan',
    },
    {
      id: 'grievance_submissions',
      label: 'Grievance Submissions',
      count: grievanceSubmissions,
      context: 'Aggregate count only (zero ticket content)',
      barPct:
        grievanceSubmissions > 0
          ? Math.max(8, Math.round((grievanceSubmissions / maxCount) * 100))
          : 0,
      tone: 'emerald',
    },
    {
      id: 'guest_demo_sessions',
      label: 'Guest Demo Sessions',
      count: guestDemoSessions,
      context:
        uniqueSessions > 0
          ? `${guestRatePct}% evaluator preview share`
          : 'Read-only sandbox launches',
      barPct: guestDemoSessions > 0 ? Math.max(8, Math.round((guestDemoSessions / maxCount) * 100)) : 0,
      tone: 'cyan',
    },
  ];
}

function EngagementMetricIcon({
  id,
}: {
  id: FeatureEngagementMetricRow['id'];
}) {
  switch (id) {
    case 'relay_ai_interactions':
      return <Bot className="h-3.5 w-3.5 text-cyan-500" aria-hidden="true" />;
    case 'successful_signups':
      return <UserPlus className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />;
    case 'successful_logins':
      return <LogIn className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />;
    case 'returning_sessions':
      return <Repeat className="h-3.5 w-3.5 text-cyan-500" aria-hidden="true" />;
    case 'grievance_submissions':
      return <ShieldAlert className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />;
    case 'guest_demo_sessions':
    default:
      return <Compass className="h-3.5 w-3.5 text-cyan-500" aria-hidden="true" />;
  }
}

function formatShortDateLabel(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function formatRelativeTime(isoString: string | null): string {
  if (!isoString) return 'No activity yet';
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return 'No activity yet';

  const diffSeconds = Math.max(0, Math.floor((Date.now() - parsed.getTime()) / 1000));
  if (diffSeconds < 60) return 'Just now';
  if (diffSeconds < 3600) return `${Math.floor(diffSeconds / 60)}m ago`;
  if (diffSeconds < 86_400) return `${Math.floor(diffSeconds / 3600)}h ago`;

  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

function formatClockTimestamp(date: Date | null): string {
  if (!date) return '—';
  return date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  });
}

function DeviceIcon({ device }: { device: AnalyticsDeviceType }) {
  switch (device) {
    case 'mobile':
      return <Smartphone className="h-3.5 w-3.5 text-cyan-500" aria-hidden="true" />;
    case 'tablet':
      return <Tablet className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />;
    case 'desktop':
    default:
      return <Laptop className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />;
  }
}

function ConnectionStatusBadge({
  status,
}: {
  status: PlatformInsightsConnectionStatus;
}) {
  if (status === 'connected') {
    return (
      <Badge variant="emerald">
        <span
          className="h-1.5 w-1.5 rounded-full bg-emerald-400"
          aria-hidden="true"
        />
        LIVE
      </Badge>
    );
  }
  if (status === 'reconnecting') {
    return (
      <Badge variant="amber">
        <span
          className="h-1.5 w-1.5 rounded-full bg-amber-400"
          aria-hidden="true"
        />
        RECONNECTING
      </Badge>
    );
  }
  return (
    <Badge variant="neutral">
      <span
        className="h-1.5 w-1.5 rounded-full bg-zinc-400"
        aria-hidden="true"
      />
      DISCONNECTED
    </Badge>
  );
}

export function PlatformInsightsPage() {
  const { permissions, canMutateRealData, isPreviewActive } =
    useWorkspaceIdentity();

  const [daysBack, setDaysBack] = useState<AnalyticsTimeframeDays>(7);
  const [summary, setSummary] = useState<PlatformInsightsSummary | null>(null);
  const [activity, setActivity] = useState<PlatformSchoolActivityPayload | null>(
    null,
  );
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);
  const [connectionStatus, setConnectionStatus] =
    useState<PlatformInsightsConnectionStatus>('disconnected');
  const [hoveredBucketDate, setHoveredBucketDate] = useState<string | null>(null);

  const lastFetchAtRef = useRef(0);
  const throttleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (throttleTimerRef.current) {
        clearTimeout(throttleTimerRef.current);
        throttleTimerRef.current = null;
      }
    };
  }, []);

  const loadTelemetry = useCallback(
    async (options: { initial?: boolean } = {}) => {
      if (!permissions.isSuperAdmin || !canMutateRealData) {
        setIsInitialLoading(false);
        return;
      }

      if (options.initial) {
        setIsInitialLoading(true);
      } else {
        setIsRefreshing(true);
      }
      setErrorMessage(null);

      try {
        const [summaryData, activityData] = await Promise.all([
          fetchPlatformInsightsSummary(daysBack),
          fetchPlatformSchoolActivity(daysBack),
        ]);

        if (!mountedRef.current) return;
        lastFetchAtRef.current = Date.now();
        setSummary(summaryData);
        setActivity(activityData);
        setLastUpdatedAt(new Date());
      } catch (err) {
        if (!mountedRef.current) return;
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Unable to load platform telemetry.',
        );
      } finally {
        if (mountedRef.current) {
          setIsInitialLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [canMutateRealData, daysBack, permissions.isSuperAdmin],
  );

  useEffect(() => {
    void loadTelemetry({ initial: true });
  }, [loadTelemetry]);

  const scheduleThrottledRefresh = useCallback(() => {
    if (!permissions.isSuperAdmin || !canMutateRealData) return;

    const elapsed = Date.now() - lastFetchAtRef.current;
    if (elapsed >= REALTIME_THROTTLE_MS) {
      if (throttleTimerRef.current) {
        clearTimeout(throttleTimerRef.current);
        throttleTimerRef.current = null;
      }
      void loadTelemetry();
      return;
    }

    if (!throttleTimerRef.current) {
      const waitMs = REALTIME_THROTTLE_MS - elapsed;
      throttleTimerRef.current = setTimeout(() => {
        throttleTimerRef.current = null;
        if (mountedRef.current) {
          void loadTelemetry();
        }
      }, waitMs);
    }
  }, [canMutateRealData, loadTelemetry, permissions.isSuperAdmin]);

  // Subscribe to sanitized Realtime broadcast signal; clean up on unmount.
  useEffect(() => {
    if (!permissions.isSuperAdmin || !canMutateRealData) {
      setConnectionStatus('disconnected');
      return;
    }

    const unsubscribe = subscribeToPlatformInsightsUpdates({
      onSignal: () => {
        scheduleThrottledRefresh();
      },
      onStatusChange: (status) => {
        if (mountedRef.current) {
          setConnectionStatus(status);
        }
      },
    });

    return () => {
      unsubscribe();
    };
  }, [canMutateRealData, permissions.isSuperAdmin, scheduleThrottledRefresh]);

  // Bounded 30s fallback polling when Realtime broadcast is reconnecting or disconnected.
  useEffect(() => {
    if (
      !permissions.isSuperAdmin ||
      !canMutateRealData ||
      connectionStatus === 'connected'
    ) {
      return;
    }

    const timer = setInterval(() => {
      if (mountedRef.current) {
        void loadTelemetry();
      }
    }, FALLBACK_POLL_INTERVAL_MS);

    return () => {
      clearInterval(timer);
    };
  }, [canMutateRealData, connectionStatus, loadTelemetry, permissions.isSuperAdmin]);

  const recentEvents = useMemo(
    () => dedupeAndCapRecentEvents(activity?.recent_events ?? []),
    [activity?.recent_events],
  );

  const deviceTotalSessions = useMemo(
    () =>
      (summary?.device_breakdown ?? []).reduce(
        (acc, item) => acc + item.sessions,
        0,
      ),
    [summary?.device_breakdown],
  );

  const maxDailyMetric = useMemo(() => {
    const points = summary?.daily_traffic ?? [];
    let maxVal = 0;
    for (const p of points) {
      if (p.page_views > maxVal) maxVal = p.page_views;
      if (p.visitor_sessions > maxVal) maxVal = p.visitor_sessions;
    }
    return maxVal;
  }, [summary?.daily_traffic]);

  const maxRouteViews = useMemo(() => {
    const routes = summary?.route_breakdown ?? [];
    return routes.reduce((acc, item) => Math.max(acc, item.views), 0);
  }, [summary?.route_breakdown]);

  const hoveredPoint = useMemo(
    () =>
      (summary?.daily_traffic ?? []).find((p) => p.date === hoveredBucketDate) ??
      null,
    [hoveredBucketDate, summary?.daily_traffic],
  );

  if (!permissions.isSuperAdmin) {
    return (
      <Card className="mx-auto max-w-xl space-y-2.5">
        <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
          <Lock className="h-4 w-4" aria-hidden="true" />
          <h2 className="text-sm font-semibold tracking-tight">
            Platform Super Admin Only
          </h2>
        </div>
        <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
          Platform Insights requires an active profile with{' '}
          <code className="font-mono">is_super_admin = true</code>. School role
          accounts cannot view cross-tenant analytics.
        </p>
      </Card>
    );
  }

  if (isPreviewActive && !canMutateRealData) {
    return (
      <Card>
        <EmptyModuleState
          icon={Activity}
          title="Authentication required"
          description="Sign in with a verified Platform Super Admin account to view live platform telemetry."
          statusLabel="AUTH REQUIRED"
        />
      </Card>
    );
  }

  if (isInitialLoading && !summary && !errorMessage) {
    return <PlatformInsightsSkeleton />;
  }

  const schoolsList = activity?.schools ?? [];
  const dailyPoints = summary?.daily_traffic ?? [];
  const hasAnyTraffic = dailyPoints.some(
    (point) => point.page_views > 0 || point.visitor_sessions > 0,
  );

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="flex flex-col justify-between gap-3 rounded-md border border-zinc-200 bg-white p-4 lg:flex-row lg:items-center dark:border-[#27272A] dark:bg-[#111113]">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
              Platform Insights
            </h2>
            <ConnectionStatusBadge status={connectionStatus} />
          </div>
          <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
            Aggregate, privacy-safe platform telemetry across StandCore Schools
            with zero individual user tracking or PII exposure.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Analytics timeframe"
            className="inline-flex items-center rounded-md border border-zinc-200 bg-zinc-50 p-0.5 dark:border-[#27272A] dark:bg-[#09090B]"
          >
            {TIMEFRAME_OPTIONS.map((opt) => {
              const isSelected = daysBack === opt.days;
              return (
                <button
                  key={opt.days}
                  type="button"
                  onClick={() => setDaysBack(opt.days)}
                  className={cn(
                    'min-h-11 cursor-pointer rounded px-2.5 py-1 text-xs font-medium transition-colors lg:min-h-0',
                    isSelected
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                      : 'text-zinc-500 hover:text-zinc-900 dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]',
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadTelemetry()}
            disabled={isRefreshing}
          >
            <RefreshCw
              className={cn('h-3.5 w-3.5', isRefreshing && 'animate-spin')}
              aria-hidden="true"
            />
            {isRefreshing ? 'Refreshing...' : 'Refresh'}
          </Button>

          <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500">
            Last updated: {formatClockTimestamp(lastUpdatedAt)}
          </span>
        </div>
      </div>

      {/* Actionable Error State */}
      {errorMessage && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-400"
        >
          <span>{errorMessage}</span>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadTelemetry()}
            disabled={isRefreshing}
          >
            Retry
          </Button>
        </div>
      )}

      {/* Top 4 KPI Cards */}
      <div className="grid grid-cols-1 divide-y divide-zinc-200 overflow-hidden rounded-md border border-zinc-200 bg-white sm:grid-cols-2 sm:divide-x sm:divide-y-0 xl:grid-cols-4 dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#111113]">
        <StatCard
          label="Unique Visitor Sessions"
          value={String(summary?.unique_visitor_sessions ?? 0)}
          sublabel="Estimated browser sessions in window"
          icon={Users}
          monoValue
        />
        <StatCard
          label="Total Page Views"
          value={String(summary?.total_page_views ?? 0)}
          sublabel="Normalized route views in window"
          icon={Eye}
          monoValue
        />
        <StatCard
          label="Onboarded Schools"
          value={String(summary?.onboarded_schools ?? 0)}
          sublabel={`Current platform total (${summary?.active_schools ?? 0} active in window)`}
          icon={Building2}
          monoValue
        />
        <StatCard
          label="Community Activity"
          value={String(summary?.community_activity ?? 0)}
          sublabel="Threads and replies in window"
          icon={MessageSquare}
          monoValue
        />
      </div>

      {/* Feature Engagement & Conversion */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-3 dark:border-[#27272A]">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-900 dark:text-[#FAFAFA]">
              Feature Engagement &amp; Conversion
            </h3>
            <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
              Aggregate funnel counts across AI interactions, onboarding, logins, grievances, and guest demos (zero PII or prompt content)
            </p>
          </div>
          <Badge variant="neutral">Aggregate Only</Badge>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {buildFeatureEngagementRows(summary).map((item) => (
            <div
              key={item.id}
              className="rounded-md border border-zinc-200 bg-zinc-50/70 p-3 dark:border-[#27272A] dark:bg-[#09090B]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200">
                  <EngagementMetricIcon id={item.id} />
                  {item.label}
                </span>
                <span className="font-mono text-sm font-semibold tabular-nums text-zinc-900 dark:text-[#FAFAFA]">
                  {item.count}
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                <div
                  style={{ width: `${item.barPct}%` }}
                  className={cn(
                    'h-full rounded-full transition-all',
                    item.tone === 'cyan' ? 'bg-cyan-500' : 'bg-emerald-500',
                  )}
                />
              </div>
              <p className="mt-1.5 text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                {item.context}
              </p>
            </div>
          ))}
        </div>
      </Card>

      {/* Visualizations Row: Daily Traffic Chart + Device & Route Breakdowns */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Daily Visitor & Page-View Trend */}
        <Card className="lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-3 dark:border-[#27272A]">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-900 dark:text-[#FAFAFA]">
                Daily Visitor &amp; Page-View Trend
              </h3>
              <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                UTC day buckets across selected {daysBack}-day window
              </p>
            </div>
            <div className="flex items-center gap-3 font-mono text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-emerald-500">
                <span className="h-2 w-2 rounded-xs bg-emerald-500" />
                Sessions
              </span>
              <span className="inline-flex items-center gap-1.5 text-cyan-400">
                <span className="h-2 w-2 rounded-xs bg-cyan-500" />
                Page Views
              </span>
            </div>
          </div>

          {!hasAnyTraffic ? (
            <div className="py-10">
              <EmptyModuleState
                icon={Activity}
                title="No traffic recorded in this window"
                description="Daily visitor sessions and page-view bars will populate automatically as schools use the platform."
              />
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              <div className="flex h-44 items-end gap-1.5 rounded-md border border-zinc-200/80 bg-zinc-50/70 px-3 pt-4 pb-2 dark:border-[#27272A] dark:bg-[#09090B]">
                {dailyPoints.map((point) => {
                  const viewPct =
                    maxDailyMetric > 0
                      ? Math.max(
                          point.page_views > 0 ? 8 : 0,
                          Math.round((point.page_views / maxDailyMetric) * 100),
                        )
                      : 0;
                  const sessionPct =
                    maxDailyMetric > 0
                      ? Math.max(
                          point.visitor_sessions > 0 ? 8 : 0,
                          Math.round(
                            (point.visitor_sessions / maxDailyMetric) * 100,
                          ),
                        )
                      : 0;

                  return (
                    <div
                      key={point.date}
                      onMouseEnter={() => setHoveredBucketDate(point.date)}
                      onMouseLeave={() => setHoveredBucketDate(null)}
                      title={`${point.date}: ${point.visitor_sessions} sessions, ${point.page_views} page views`}
                      className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
                    >
                      <div className="flex h-full w-full items-end justify-center gap-0.5">
                        <div
                          style={{ height: `${sessionPct}%` }}
                          className="w-1/2 max-w-[14px] rounded-t-xs bg-emerald-500/85 transition-all group-hover:bg-emerald-400"
                        />
                        <div
                          style={{ height: `${viewPct}%` }}
                          className="w-1/2 max-w-[14px] rounded-t-xs bg-cyan-500/80 transition-all group-hover:bg-cyan-400"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                <span className="font-mono">
                  {dailyPoints[0] ? formatShortDateLabel(dailyPoints[0].date) : ''}
                </span>
                <span className="font-mono text-zinc-700 dark:text-zinc-300">
                  {hoveredPoint
                    ? `${formatShortDateLabel(hoveredPoint.date)}: ${hoveredPoint.visitor_sessions} sessions / ${hoveredPoint.page_views} views`
                    : 'Hover any bar for daily counts'}
                </span>
                <span className="font-mono">
                  {dailyPoints[dailyPoints.length - 1]
                    ? formatShortDateLabel(dailyPoints[dailyPoints.length - 1].date)
                    : ''}
                </span>
              </div>
            </div>
          )}
        </Card>

        {/* Device Distribution & Route Breakdown */}
        <div className="space-y-4 lg:col-span-5">
          <Card>
            <div className="border-b border-zinc-200 pb-2.5 dark:border-[#27272A]">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-900 dark:text-[#FAFAFA]">
                Device Distribution
              </h3>
              <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                Estimated unique sessions per device class
              </p>
            </div>

            {deviceTotalSessions === 0 ? (
              <p className="py-4 text-xs text-zinc-500 dark:text-[#A1A1AA]">
                No device telemetry recorded in this window.
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                {(summary?.device_breakdown ?? []).map((item) => {
                  const pct =
                    deviceTotalSessions > 0
                      ? Math.round((item.sessions / deviceTotalSessions) * 100)
                      : 0;
                  return (
                    <div key={item.device_type} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="inline-flex items-center gap-1.5 font-medium capitalize text-zinc-800 dark:text-zinc-200">
                          <DeviceIcon device={item.device_type} />
                          {item.device_type}
                        </span>
                        <span className="font-mono text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                          {item.sessions} ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                        <div
                          style={{ width: `${pct}%` }}
                          className="h-full rounded-full bg-emerald-500 transition-all"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card>
            <div className="border-b border-zinc-200 pb-2.5 dark:border-[#27272A]">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-900 dark:text-[#FAFAFA]">
                Top Routes
              </h3>
              <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                Most visited normalized routes
              </p>
            </div>

            {(summary?.route_breakdown ?? []).length === 0 ? (
              <p className="py-4 text-xs text-zinc-500 dark:text-[#A1A1AA]">
                No route views recorded yet.
              </p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {(summary?.route_breakdown ?? []).map((route) => {
                  const sharePct =
                    maxRouteViews > 0
                      ? Math.max(6, Math.round((route.views / maxRouteViews) * 100))
                      : 0;
                  return (
                    <div key={route.route_path} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <code className="break-words font-mono text-[11px] text-zinc-800 [overflow-wrap:anywhere] dark:text-zinc-200">
                          {route.route_path}
                        </code>
                        <span className="shrink-0 font-mono text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                          {route.views}
                        </span>
                      </div>
                      <div className="h-1 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                        <div
                          style={{ width: `${sharePct}%` }}
                          className="h-full rounded-full bg-cyan-500"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      </div>

      {/* Bottom Grid: Per-School Activity Table & Anonymized Recent Activity */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Per-School Activity */}
        <Card className="lg:col-span-7">
          <div className="flex items-center justify-between gap-2 border-b border-zinc-200 pb-3 dark:border-[#27272A]">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-900 dark:text-[#FAFAFA]">
                Per-School Activity
              </h3>
              <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                Authenticated tenant sessions and non-hidden community posts
              </p>
            </div>
            <Badge variant="neutral">{schoolsList.length} schools</Badge>
          </div>

          {schoolsList.length === 0 ? (
            <div className="py-8">
              <EmptyModuleState
                icon={Building2}
                title="No onboarded schools found"
                description="Active and pilot school tenants will appear here once registered."
              />
            </div>
          ) : (
            <>
              <div className="mt-3 space-y-2.5 md:hidden">
                {schoolsList.map((row) => (
                  <div
                    key={row.school_id}
                    className="rounded-md border border-zinc-200 bg-zinc-50/60 p-3 dark:border-[#27272A] dark:bg-[#09090B]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                          {row.school_code}
                        </div>
                        <div className="truncate text-xs font-medium text-zinc-900 dark:text-[#FAFAFA]">
                          {row.school_name}
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                        {formatRelativeTime(row.last_active_at)}
                      </span>
                    </div>

                    <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-zinc-200 pt-2 dark:border-[#27272A]">
                      <div>
                        <div className="font-mono text-[10px] uppercase text-zinc-400">
                          Sessions
                        </div>
                        <div className="font-mono text-xs font-semibold tabular-nums text-zinc-900 dark:text-[#FAFAFA]">
                          {row.active_sessions}
                        </div>
                      </div>
                      <div>
                        <div className="font-mono text-[10px] uppercase text-zinc-400">
                          Threads
                        </div>
                        <div className="font-mono text-xs font-semibold tabular-nums text-zinc-900 dark:text-[#FAFAFA]">
                          {row.threads_count}
                        </div>
                      </div>
                      <div>
                        <div className="font-mono text-[10px] uppercase text-zinc-400">
                          Replies
                        </div>
                        <div className="font-mono text-xs font-semibold tabular-nums text-zinc-900 dark:text-[#FAFAFA]">
                          {row.replies_count}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-3 hidden overflow-x-auto md:block">
                <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-zinc-200 font-mono text-[10px] uppercase tracking-wider text-zinc-500 dark:border-[#27272A] dark:text-[#A1A1AA]">
                      <th className="py-2 pr-3 font-medium">School Code</th>
                      <th className="py-2 pr-3 font-medium">School Name</th>
                      <th className="py-2 pr-3 text-right font-medium">
                        Active Sessions
                      </th>
                      <th className="py-2 pr-3 text-right font-medium">Threads</th>
                      <th className="py-2 pr-3 text-right font-medium">Replies</th>
                      <th className="py-2 text-right font-medium">Last Active</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 dark:divide-[#27272A]">
                    {schoolsList.map((row) => (
                      <tr
                        key={row.school_id}
                        className="transition-colors hover:bg-zinc-50/80 dark:hover:bg-zinc-900/40"
                      >
                        <td className="py-2.5 pr-3 font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                          {row.school_code}
                        </td>
                        <td className="max-w-[200px] truncate py-2.5 pr-3 font-medium text-zinc-900 dark:text-[#FAFAFA]">
                          {row.school_name}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-zinc-700 dark:text-zinc-200">
                          {row.active_sessions}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-zinc-700 dark:text-zinc-200">
                          {row.threads_count}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-zinc-700 dark:text-zinc-200">
                          {row.replies_count}
                        </td>
                        <td className="py-2.5 text-right font-mono text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                          {formatRelativeTime(row.last_active_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </Card>

        {/* Anonymized Recent Activity Feed */}
        <Card className="lg:col-span-5">
          <div className="flex items-center justify-between gap-2 border-b border-zinc-200 pb-3 dark:border-[#27272A]">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-900 dark:text-[#FAFAFA]">
                Recent Activity
              </h3>
              <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                Latest 15 anonymized platform events (zero user identifiers)
              </p>
            </div>
            <Globe className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
          </div>

          {recentEvents.length === 0 ? (
            <div className="py-8">
              <EmptyModuleState
                icon={Globe}
                title="No recent events"
                description="Sanitized route views and community actions will appear here as activity arrives."
              />
            </div>
          ) : (
            <ul className="mt-3 divide-y divide-zinc-200 dark:divide-[#27272A]">
              {recentEvents.map((evt) => (
                <li
                  key={evt.id}
                  className="flex items-start justify-between gap-2.5 py-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="break-words font-medium text-zinc-900 [overflow-wrap:anywhere] dark:text-[#FAFAFA]">
                      {formatEventFeedLabel(evt.event_type, evt.route_path)}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                      <span className="font-mono text-emerald-600 dark:text-emerald-400">
                        {evt.school_code ?? 'PUBLIC'}
                      </span>
                      <span>&middot;</span>
                      <span className="truncate">{evt.school_name}</span>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <Badge variant="neutral" className="px-1.5 py-0 text-[10px]">
                      {evt.device_type}
                    </Badge>
                    <span className="font-mono text-[10px] text-zinc-400 dark:text-zinc-500">
                      {formatRelativeTime(evt.created_at)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
