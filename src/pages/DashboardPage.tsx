import { useId } from 'react';
import { motion } from 'framer-motion';
import {
  BarChart3,
  Building2,
  CalendarDays,
  CheckCircle2,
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
  FAST_TRANSITION,
  staggerContainerVariants,
  staggerItemVariants,
} from '../lib/motion';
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
import { Badge } from '../components/ui/Badge';
import { DashboardLoadingSkeleton } from '../components/ui/Skeleton';
import { StatCard } from '../components/ui/StatCard';

interface DashboardPageProps {
  onNavigate: (route: NavRouteId) => void;
}

export function DashboardPage({ onNavigate }: DashboardPageProps) {
  const {
    profile,
    school,
    activeAcademicYear,
    enrollments,
    isLoading,
  } = useAuth();
  const { previewRole, setPreviewRole } = useDevPreview();
  const { activeRole, isPreviewActive, permissions } = useWorkspaceIdentity();

  const roleSwitchId = useId();
  const roleMeta = ROLE_META[activeRole];
  const greetingName =
    profile?.full_name?.trim() ||
    (isPreviewActive ? `${roleMeta.label} Workspace` : 'School Workspace');

  if (isLoading) {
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
        className="flex flex-col justify-between gap-4 rounded-md border border-zinc-200 bg-white p-4 lg:flex-row lg:items-center dark:border-[#27272A] dark:bg-[#111113]"
      >
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="neutral">{roleMeta.label}</Badge>
            {activeAcademicYear && (
              <span className="font-mono text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                AY {activeAcademicYear.year_name}
              </span>
            )}
          </div>

          <h2 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
            {greetingName}
            {school ? ` — ${school.name}` : ''}
          </h2>
          <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
            {roleMeta.welcomeSubtitle}
          </p>
        </div>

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
        <motion.div
          variants={staggerItemVariants}
          className="grid grid-cols-1 gap-4 lg:grid-cols-12"
        >
          <div className="space-y-4 lg:col-span-7">
            <div className="grid grid-cols-1 divide-y divide-zinc-200 overflow-hidden rounded-md border border-zinc-200 bg-white sm:grid-cols-2 sm:divide-x sm:divide-y-0 dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#111113]">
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
                value="0"
                sublabel="Private submissions"
                icon={ShieldAlert}
                monoValue
              />
            </div>
            <AnnouncementsCard onNavigate={onNavigate} />
            <UpcomingEventsCard onNavigate={onNavigate} />
          </div>

          <div className="space-y-4 lg:col-span-5">
            <GrievanceStatusCard onNavigate={onNavigate} variant="student" />
            <CommunityActivityCard onNavigate={onNavigate} />
            <RelayAiSpotlightCard onNavigate={onNavigate} />
            <RecentActivityCard />
          </div>
        </motion.div>
      )}

      {activeRole === 'administrator' && (
        <motion.div variants={staggerItemVariants} className="space-y-4">
          <div className="grid grid-cols-1 divide-y divide-zinc-200 overflow-hidden rounded-md border border-zinc-200 bg-white sm:grid-cols-2 sm:divide-x sm:divide-y-0 xl:grid-cols-4 dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#111113]">
            <StatCard
              label="School Code"
              value={school?.school_code ?? '—'}
              sublabel={school?.name ?? 'School tenant'}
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
              label="Grievance Queue"
              value={permissions.canAccessGrievances ? 'AUTHORIZED' : 'RESTRICTED'}
              sublabel="Profile permission"
              icon={ShieldAlert}
              monoValue
            />
            <StatCard
              label="Active Polls"
              value="0"
              sublabel="Open surveys"
              icon={BarChart3}
              monoValue
            />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-8">
              <GrievanceStatusCard onNavigate={onNavigate} variant="admin" />
              <div className="grid grid-cols-1 divide-y divide-zinc-200 overflow-hidden rounded-md border border-zinc-200 bg-white md:grid-cols-2 md:divide-x md:divide-y-0 dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#111113]">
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
                  <p className="mt-2 text-xs text-zinc-500 dark:text-[#A1A1AA]">
                    No notices published.
                  </p>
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
                  <p className="mt-2 text-xs text-zinc-500 dark:text-[#A1A1AA]">
                    No scheduled events.
                  </p>
                </div>
              </div>
            </div>
            <div className="space-y-4 lg:col-span-4">
              <CommunityActivityCard onNavigate={onNavigate} />
              <RecentActivityCard />
              <RelayAiSpotlightCard onNavigate={onNavigate} />
            </div>
          </div>
        </motion.div>
      )}

      {activeRole === 'principal' && (
        <motion.div variants={staggerItemVariants} className="space-y-4">
          <div className="grid grid-cols-1 divide-y divide-zinc-200 overflow-hidden rounded-md border border-zinc-200 bg-white sm:grid-cols-3 sm:divide-x sm:divide-y-0 dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#111113]">
            <StatCard
              label="School"
              value={school?.school_code ?? '—'}
              sublabel={school?.name ?? 'Principal office'}
              icon={ShieldCheck}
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
              label="Oversight"
              value={permissions.canAccessGrievances ? 'AUTHORIZED' : 'RESTRICTED'}
              sublabel="Grievance permission"
              icon={ShieldAlert}
              monoValue
            />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-6">
              <GrievanceStatusCard onNavigate={onNavigate} variant="principal" />
              <AnnouncementsCard onNavigate={onNavigate} />
              <RecentActivityCard />
            </div>
            <div className="space-y-4 lg:col-span-6">
              <CommunityActivityCard onNavigate={onNavigate} />
              <UpcomingEventsCard onNavigate={onNavigate} />
              <RelayAiSpotlightCard onNavigate={onNavigate} />
            </div>
          </div>
        </motion.div>
      )}

      {activeRole === 'teacher' && (
        <motion.div variants={staggerItemVariants} className="space-y-4">
          <div className="grid grid-cols-1 divide-y divide-zinc-200 overflow-hidden rounded-md border border-zinc-200 bg-white sm:grid-cols-3 sm:divide-x sm:divide-y-0 dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#111113]">
            <StatCard
              label="School"
              value={school?.school_code ?? '—'}
              sublabel={activeAcademicYear?.year_name ?? 'Academic year'}
              icon={Building2}
              monoValue
            />
            <StatCard
              label="Channels"
              value="0"
              sublabel="School community"
              icon={Users}
              monoValue
            />
            <StatCard
              label="Class Polls"
              value="0"
              sublabel="Open feedback polls"
              icon={BarChart3}
              monoValue
            />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              <AnnouncementsCard onNavigate={onNavigate} />
              <CommunityActivityCard onNavigate={onNavigate} />
              <RecentActivityCard />
            </div>
            <div className="space-y-4 lg:col-span-5">
              <UpcomingEventsCard onNavigate={onNavigate} />
              <RelayAiSpotlightCard onNavigate={onNavigate} />
            </div>
          </div>
        </motion.div>
      )}

      {activeRole === 'counsellor' && (
        <motion.div variants={staggerItemVariants} className="space-y-4">
          <div className="grid grid-cols-1 divide-y divide-zinc-200 overflow-hidden rounded-md border border-zinc-200 bg-white sm:grid-cols-3 sm:divide-x sm:divide-y-0 dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#111113]">
            <StatCard
              label="Case Queue"
              value={permissions.canAccessGrievances ? 'AUTHORIZED' : 'RESTRICTED'}
              sublabel="Support scope"
              icon={ShieldAlert}
              monoValue
            />
            <StatCard
              label="Sessions"
              value="0"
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
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              <GrievanceStatusCard onNavigate={onNavigate} variant="counsellor" />
              <RecentActivityCard />
            </div>
            <div className="space-y-4 lg:col-span-5">
              <UpcomingEventsCard onNavigate={onNavigate} />
              <RelayAiSpotlightCard onNavigate={onNavigate} />
            </div>
          </div>
        </motion.div>
      )}

      {activeRole === 'super_admin' && (
        <motion.div variants={staggerItemVariants} className="space-y-4">
          <div className="grid grid-cols-1 divide-y divide-zinc-200 overflow-hidden rounded-md border border-zinc-200 bg-white sm:grid-cols-2 sm:divide-x sm:divide-y-0 dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#111113]">
            <StatCard
              label="Scope"
              value="MULTI-TENANT"
              sublabel="All registered schools"
              icon={Building2}
              monoValue
            />
            <StatCard
              label="RLS"
              value="ENFORCED"
              sublabel="Zero anon access"
              icon={ShieldCheck}
              monoValue
            />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              <RecentActivityCard />
            </div>
            <div className="space-y-4 lg:col-span-5">
              <div className="rounded-md border border-zinc-200 bg-white p-4 dark:border-[#27272A] dark:bg-[#111113]">
                <h3 className="text-xs font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
                  Platform Governance
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-500 dark:text-[#A1A1AA]">
                  Register school tenants under Schools and provision school
                  administrators under Tenant Accounts.
                </p>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </motion.div>
  );
}
