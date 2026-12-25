import { useEffect, useId, useState } from 'react';
import { motion } from 'framer-motion';
import {
  BarChart3,
  Building2,
  CalendarDays,
  CheckCircle2,
  FileText,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { PREVIEWABLE_ROLES, ROLE_META } from '../config/navigation';
import { useAuth } from '../context/AuthContext';
import { IS_DEV_PREVIEW_ENABLED, useDevPreview } from '../context/DevPreviewContext';
import { useWorkspaceIdentity } from '../hooks/useWorkspaceIdentity';
import { cn } from '../lib/cn';
import {
  GUEST_DASHBOARD_SUMMARY,
  GUEST_SAMPLE_SCHOOL,
} from '../lib/guestDemoData';
import { consumeWeeklyDigestIntent } from '../lib/workspaceIntents';
import {
  FAST_TRANSITION,
  staggerContainerVariants,
  staggerItemVariants,
} from '../lib/motion';
import {
  getDashboardCampusSummary,
  type DashboardCampusSummary,
} from '../services';
import type { NavRouteId } from '../types/dashboard';
import {
  AnnouncementsCard,
  CommunityActivityCard,
  GrievanceStatusCard,
  QuickActionsBar,
  RecentActivityCard,
  RelayAiSpotlightCard,
  UpcomingEventsCard,
} from '../components/dashboard/DashboardWidgets';
import { WeeklyDigestModal } from '../components/insights/WeeklyDigestModal';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { DashboardLoadingSkeleton } from '../components/ui/Skeleton';
import { StatCard } from '../components/ui/StatCard';

interface DashboardPageProps {
  onNavigate: (route: NavRouteId) => void;
}

export function DashboardPage({ onNavigate }: DashboardPageProps) {
  const {
    user,
    profile,
    school,
    activeAcademicYear,
    enrollments,
    isLoading,
  } = useAuth();
  const { previewRole, setPreviewRole } = useDevPreview();
  const {
    activeRole,
    isPreviewActive,
    isGuestMode,
    canMutateRealData,
    permissions,
  } = useWorkspaceIdentity();

  const [summary, setSummary] = useState<DashboardCampusSummary | null>(null);
  const [isDigestOpen, setIsDigestOpen] = useState(false);

  useEffect(() => {
    const canExport = activeRole === 'administrator' || activeRole === 'principal';
    if (!canExport) return;
    if (consumeWeeklyDigestIntent()) {
      setIsDigestOpen(true);
    }
    const handleDigestIntent = () => {
      if (consumeWeeklyDigestIntent()) {
        setIsDigestOpen(true);
      } else {
        setIsDigestOpen(true);
      }
    };
    window.addEventListener('standcore:open-weekly-digest', handleDigestIntent);
    return () =>
      window.removeEventListener('standcore:open-weekly-digest', handleDigestIntent);
  }, [activeRole]);

  useEffect(() => {
    if (isGuestMode) {
      setSummary(GUEST_DASHBOARD_SUMMARY);
      return;
    }
    if (isLoading || !canMutateRealData) {
      setSummary(null);
      return;
    }

    let cancelled = false;
    void getDashboardCampusSummary({
      schoolId: school?.id ?? null,
      role: activeRole,
      canAccessGrievances: permissions.canAccessGrievances,
      userId: user?.id ?? null,
      isSuperAdmin: permissions.isSuperAdmin,
    }).then((result) => {
      if (!cancelled) {
        setSummary(result);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [
    activeRole,
    canMutateRealData,
    isGuestMode,
    isLoading,
    permissions.canAccessGrievances,
    permissions.isSuperAdmin,
    school?.id,
    user?.id,
  ]);

  const roleSwitchId = useId();
  const roleMeta = ROLE_META[activeRole];
  const greetingName = isGuestMode
    ? 'Guest Campus Preview'
    : profile?.full_name?.trim() ||
      (isPreviewActive ? `${roleMeta.label} Workspace` : 'School Workspace');
  const displaySchoolName = isGuestMode ? GUEST_SAMPLE_SCHOOL.name : school?.name;
  const displayAcademicYear = isGuestMode
    ? GUEST_SAMPLE_SCHOOL.academic_year
    : activeAcademicYear?.year_name;

  if (isLoading && !isGuestMode) {
    return <DashboardLoadingSkeleton />;
  }

  return (
    <motion.div
      key={activeRole}
      variants={staggerContainerVariants}
      initial="hidden"
      animate="visible"
      className="space-y-4"
    >
      {/* Workspace Header */}
      <motion.div
        variants={staggerItemVariants}
        className="flex flex-col justify-between gap-4 rounded-xl border border-zinc-200/85 bg-white p-4 shadow-[0_1px_2px_rgba(9,9,11,0.03)] sm:p-5 lg:flex-row lg:items-center dark:border-white/[0.08] dark:bg-[#111113] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]"
      >
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="neutral">
              {isGuestMode ? 'Guest Preview' : roleMeta.label}
            </Badge>
            {displayAcademicYear && (
              <span className="font-mono text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                AY {displayAcademicYear}
              </span>
            )}
          </div>

          <h2 className="text-lg font-semibold tracking-[-0.02em] text-zinc-900 dark:text-[#FAFAFA]">
            {greetingName}
            {displaySchoolName ? ` — ${displaySchoolName}` : ''}
          </h2>
          <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
            {roleMeta.welcomeSubtitle}
          </p>
        </div>

        {(activeRole === 'administrator' || activeRole === 'principal') && (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setIsDigestOpen(true)}
              disabled={!canMutateRealData && !isGuestMode}
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              Export Weekly Digest
            </Button>
          </div>
        )}

        {IS_DEV_PREVIEW_ENABLED && isPreviewActive && (
          <div className="shrink-0 space-y-1.5 rounded-md border border-zinc-200 bg-zinc-50 p-2 dark:border-[#27272A] dark:bg-[#09090B]">
            <div className="px-1 font-mono text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              Preview Role
            </div>
            <div className="flex flex-wrap gap-1">
              {PREVIEWABLE_ROLES.map((roleOption) => {
                const isSelected = previewRole === roleOption;
                return (
                  <button
                    key={roleOption}
                    type="button"
                    onClick={() => setPreviewRole(roleOption)}
                    className={cn(
                      'relative cursor-pointer rounded-sm px-2 py-1 text-xs font-medium transition-colors',
                      isSelected
                        ? 'text-zinc-900 dark:text-[#FAFAFA]'
                        : 'text-zinc-500 hover:text-zinc-900 dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]',
                    )}
                  >
                    {isSelected && (
                      <motion.span
                        layoutId={`role-pill-${roleSwitchId}`}
                        transition={FAST_TRANSITION}
                        aria-hidden="true"
                        className="absolute inset-0 rounded-sm border border-zinc-200 bg-white dark:border-[#27272A] dark:bg-[#18181B]"
                      />
                    )}
                    <span className="relative z-10">
                      {ROLE_META[roleOption].shortLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </motion.div>

      {/* Flush Quick Actions Strip */}
      <motion.div variants={staggerItemVariants}>
        <QuickActionsBar onNavigate={onNavigate} />
      </motion.div>

      {/* Role-Specific Dashboard Layouts */}
      {activeRole === 'student' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <motion.div
              variants={staggerItemVariants}
              data-tour-id="tour-dashboard-metrics"
              className="grid grid-cols-1 divide-y divide-zinc-200/80 overflow-hidden rounded-xl border border-zinc-200/85 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.03)] sm:grid-cols-2 sm:divide-x sm:divide-y-0 dark:divide-white/[0.06] dark:border-white/[0.08] dark:bg-[#111113] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]"
            >
              <StatCard
                label="Enrollment"
                value={enrollments[0]?.enrollment_status ?? '—'}
                sublabel={
                  enrollments[0]
                    ? `${enrollments[0].class_name} ${enrollments[0].section}`.trim()
                    : 'No enrollment record'
                }
                icon={CheckCircle2}
                monoValue
              />
              <StatCard
                label="My Grievances"
                value={String(summary?.myGrievancesCount ?? 0)}
                sublabel="Private submissions"
                icon={ShieldAlert}
                monoValue
              />
            </motion.div>
            <motion.div variants={staggerItemVariants} className="space-y-4">
              <AnnouncementsCard
                onNavigate={onNavigate}
                notices={summary?.recentAnnouncements}
              />
              <UpcomingEventsCard
                onNavigate={onNavigate}
                events={summary?.upcomingEvents}
              />
            </motion.div>
          </div>

          <motion.div
            variants={staggerItemVariants}
            className="space-y-4 lg:col-span-5"
          >
            <GrievanceStatusCard onNavigate={onNavigate} variant="student" />
            <CommunityActivityCard
              onNavigate={onNavigate}
              discussions={summary?.discussionsCount}
              pollVotes={summary?.pollVotesCount}
              clubPosts={summary?.clubThreadsCount}
            />
            <RelayAiSpotlightCard onNavigate={onNavigate} />
            <RecentActivityCard activities={summary?.recentActivities} />
          </motion.div>
        </div>
      )}

      {activeRole === 'administrator' && (
        <>
          <motion.div
            variants={staggerItemVariants}
            className="grid grid-cols-1 divide-y divide-zinc-200/80 overflow-hidden rounded-xl border border-zinc-200/85 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.03)] sm:grid-cols-2 sm:divide-x sm:divide-y-0 xl:grid-cols-4 dark:divide-white/[0.06] dark:border-white/[0.08] dark:bg-[#111113] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]"
          >
            <StatCard
              label="School Code"
              value={school?.school_code ?? '—'}
              sublabel={school?.name ?? 'Active school'}
              icon={Building2}
              monoValue
            />
            <StatCard
              label="Academic Year"
              value={activeAcademicYear?.year_name ?? '—'}
              sublabel="Active cycle"
              icon={CalendarDays}
              monoValue
            />
            <StatCard
              label="Support Queue"
              value={permissions.canAccessGrievances ? 'Enabled' : 'Restricted'}
              sublabel="Profile access"
              icon={ShieldAlert}
            />
            <StatCard
              label="Active Polls"
              value={String(summary?.activePollsCount ?? 0)}
              sublabel="Open surveys"
              icon={BarChart3}
              monoValue
            />
          </motion.div>

          <motion.div
            variants={staggerItemVariants}
            className="grid grid-cols-1 gap-4 lg:grid-cols-12"
          >
            <div className="space-y-4 lg:col-span-8">
              <GrievanceStatusCard onNavigate={onNavigate} variant="admin" />
              <div className="grid grid-cols-1 divide-y divide-zinc-200/80 overflow-hidden rounded-xl border border-zinc-200/85 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.03)] md:grid-cols-2 md:divide-x md:divide-y-0 dark:divide-white/[0.06] dark:border-white/[0.08] dark:bg-[#111113] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]">
                <div className="p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                      Announcements
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigate('announcements')}
                      className="cursor-pointer font-mono text-[11px] text-zinc-500 hover:text-zinc-900 dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
                    >
                      Manage &rarr;
                    </button>
                  </div>
                  {summary && summary.recentAnnouncements.length > 0 ? (
                    <div className="mt-2 space-y-1">
                      <p className="truncate break-words text-xs font-medium text-zinc-800 [overflow-wrap:anywhere] dark:text-zinc-200">
                        {summary.recentAnnouncements[0].title}
                      </p>
                      <p className="text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                        {summary.recentAnnouncements.length} recent notice
                        {summary.recentAnnouncements.length === 1 ? '' : 's'}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-zinc-500 dark:text-[#A1A1AA]">
                      No notices published.
                    </p>
                  )}
                </div>
                <div className="p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                      School Calendar
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigate('events')}
                      className="cursor-pointer font-mono text-[11px] text-zinc-500 hover:text-zinc-900 dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
                    >
                      Open &rarr;
                    </button>
                  </div>
                  {summary && summary.upcomingEvents.length > 0 ? (
                    <div className="mt-2 space-y-1">
                      <p className="truncate break-words text-xs font-medium text-zinc-800 [overflow-wrap:anywhere] dark:text-zinc-200">
                        {summary.upcomingEvents[0].title}
                      </p>
                      <p className="text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                        {summary.upcomingEvents.length} upcoming event
                        {summary.upcomingEvents.length === 1 ? '' : 's'}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-zinc-500 dark:text-[#A1A1AA]">
                      No scheduled events.
                    </p>
                  )}
                </div>
              </div>
            </div>
            <div className="space-y-4 lg:col-span-4">
              <CommunityActivityCard
                onNavigate={onNavigate}
                discussions={summary?.discussionsCount}
                pollVotes={summary?.pollVotesCount}
                clubPosts={summary?.clubThreadsCount}
              />
              <RecentActivityCard activities={summary?.recentActivities} />
              <RelayAiSpotlightCard onNavigate={onNavigate} />
            </div>
          </motion.div>
        </>
      )}

      {activeRole === 'principal' && (
        <>
          <motion.div
            variants={staggerItemVariants}
            data-tour-id="tour-dashboard-metrics"
            className="grid grid-cols-1 divide-y divide-zinc-200/80 overflow-hidden rounded-xl border border-zinc-200/85 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.03)] sm:grid-cols-3 sm:divide-x sm:divide-y-0 dark:divide-white/[0.06] dark:border-white/[0.08] dark:bg-[#111113] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]"
          >
            <StatCard
              label="School"
              value={isGuestMode ? GUEST_SAMPLE_SCHOOL.school_code : (school?.school_code ?? '—')}
              sublabel={isGuestMode ? GUEST_SAMPLE_SCHOOL.name : (school?.name ?? 'Principal office')}
              icon={ShieldCheck}
              monoValue
            />
            <StatCard
              label="Academic Year"
              value={
                isGuestMode
                  ? GUEST_SAMPLE_SCHOOL.academic_year
                  : (activeAcademicYear?.year_name ?? '—')
              }
              sublabel="Active cycle"
              icon={CalendarDays}
              monoValue
            />
            <StatCard
              label="Oversight"
              value={permissions.canAccessGrievances ? 'Enabled' : 'Restricted'}
              sublabel={isGuestMode ? 'Sample preview only' : 'Support cases'}
              icon={ShieldAlert}
            />
          </motion.div>

          <motion.div
            variants={staggerItemVariants}
            className="grid grid-cols-1 gap-4 lg:grid-cols-12"
          >
            <div className="space-y-4 lg:col-span-6">
              <GrievanceStatusCard onNavigate={onNavigate} variant="principal" />
              <AnnouncementsCard
                onNavigate={onNavigate}
                notices={summary?.recentAnnouncements}
              />
              <RecentActivityCard activities={summary?.recentActivities} />
            </div>
            <div className="space-y-4 lg:col-span-6">
              <CommunityActivityCard
                onNavigate={onNavigate}
                discussions={summary?.discussionsCount}
                pollVotes={summary?.pollVotesCount}
                clubPosts={summary?.clubThreadsCount}
              />
              <UpcomingEventsCard
                onNavigate={onNavigate}
                events={summary?.upcomingEvents}
              />
              <RelayAiSpotlightCard onNavigate={onNavigate} />
            </div>
          </motion.div>
        </>
      )}

      {activeRole === 'teacher' && (
        <>
          <motion.div
            variants={staggerItemVariants}
            data-tour-id="tour-dashboard-metrics"
            className="grid grid-cols-1 divide-y divide-zinc-200/80 overflow-hidden rounded-xl border border-zinc-200/85 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.03)] sm:grid-cols-3 sm:divide-x sm:divide-y-0 dark:divide-white/[0.06] dark:border-white/[0.08] dark:bg-[#111113] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]"
          >
            <StatCard
              label="School"
              value={isGuestMode ? GUEST_SAMPLE_SCHOOL.school_code : (school?.school_code ?? '—')}
              sublabel={
                isGuestMode
                  ? GUEST_SAMPLE_SCHOOL.academic_year
                  : (activeAcademicYear?.year_name ?? 'Academic year')
              }
              icon={Building2}
              monoValue
            />
            <StatCard
              label="Channels"
              value={String(summary?.channelsCount ?? 0)}
              sublabel="School community"
              icon={Users}
              monoValue
            />
            <StatCard
              label="Class Polls"
              value={String(summary?.activePollsCount ?? 0)}
              sublabel="Open feedback polls"
              icon={BarChart3}
              monoValue
            />
          </motion.div>

          <motion.div
            variants={staggerItemVariants}
            className="grid grid-cols-1 gap-4 lg:grid-cols-12"
          >
            <div className="space-y-4 lg:col-span-7">
              <AnnouncementsCard
                onNavigate={onNavigate}
                notices={summary?.recentAnnouncements}
              />
              <CommunityActivityCard
                onNavigate={onNavigate}
                discussions={summary?.discussionsCount}
                pollVotes={summary?.pollVotesCount}
                clubPosts={summary?.clubThreadsCount}
              />
              <RecentActivityCard activities={summary?.recentActivities} />
            </div>
            <div className="space-y-4 lg:col-span-5">
              <UpcomingEventsCard
                onNavigate={onNavigate}
                events={summary?.upcomingEvents}
              />
              <RelayAiSpotlightCard onNavigate={onNavigate} />
            </div>
          </motion.div>
        </>
      )}

      {activeRole === 'counsellor' && (
        <>
          <motion.div
            variants={staggerItemVariants}
            className="grid grid-cols-1 divide-y divide-zinc-200/80 overflow-hidden rounded-xl border border-zinc-200/85 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.03)] sm:grid-cols-3 sm:divide-x sm:divide-y-0 dark:divide-white/[0.06] dark:border-white/[0.08] dark:bg-[#111113] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]"
          >
            <StatCard
              label="Case Queue"
              value={permissions.canAccessGrievances ? 'Enabled' : 'Restricted'}
              sublabel="Support scope"
              icon={ShieldAlert}
            />
            <StatCard
              label="Sessions"
              value={String(summary?.sessionsCount ?? 0)}
              sublabel="Scheduled check-ins"
              icon={CalendarDays}
              monoValue
            />
            <StatCard
              label="Academic Year"
              value={activeAcademicYear?.year_name ?? '—'}
              sublabel={school?.name ?? 'School'}
              icon={Building2}
              monoValue
            />
          </motion.div>

          <motion.div
            variants={staggerItemVariants}
            className="grid grid-cols-1 gap-4 lg:grid-cols-12"
          >
            <div className="space-y-4 lg:col-span-7">
              <GrievanceStatusCard onNavigate={onNavigate} variant="counsellor" />
              <RecentActivityCard activities={summary?.recentActivities} />
            </div>
            <div className="space-y-4 lg:col-span-5">
              <UpcomingEventsCard
                onNavigate={onNavigate}
                events={summary?.upcomingEvents}
              />
              <RelayAiSpotlightCard onNavigate={onNavigate} />
            </div>
          </motion.div>
        </>
      )}

      {activeRole === 'super_admin' && (
        <>
          <motion.div
            variants={staggerItemVariants}
            className="grid grid-cols-1 divide-y divide-zinc-200/80 overflow-hidden rounded-xl border border-zinc-200/85 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.03)] sm:grid-cols-2 sm:divide-x sm:divide-y-0 dark:divide-white/[0.06] dark:border-white/[0.08] dark:bg-[#111113] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]"
          >
            <StatCard
              label="Registered Schools"
              value={String(summary?.platformSchoolsCount ?? 0)}
              sublabel="Active and pilot campuses"
              icon={Building2}
              monoValue
            />
            <StatCard
              label="Active Accounts"
              value={String(summary?.platformActiveUsersCount ?? 0)}
              sublabel="Across registered schools"
              icon={Users}
              monoValue
            />
          </motion.div>

          <motion.div
            variants={staggerItemVariants}
            className="grid grid-cols-1 gap-4 lg:grid-cols-12"
          >
            <div className="space-y-4 lg:col-span-7">
              <RecentActivityCard activities={summary?.recentActivities} />
            </div>
            <div className="space-y-4 lg:col-span-5">
              <div className="rounded-xl border border-zinc-200/85 bg-white p-4 shadow-[0_1px_2px_rgba(9,9,11,0.03)] dark:border-white/[0.08] dark:bg-[#111113] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]">
                <h3 className="text-xs font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
                  Platform Governance
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-500 dark:text-[#A1A1AA]">
                  Register campuses under Schools and manage administrator
                  accounts under Tenant Accounts.
                </p>
              </div>
            </div>
          </motion.div>
        </>
      )}

      <WeeklyDigestModal
        isOpen={isDigestOpen}
        onClose={() => setIsDigestOpen(false)}
      />
    </motion.div>
  );
}
