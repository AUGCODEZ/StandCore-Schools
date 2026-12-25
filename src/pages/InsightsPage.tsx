import { useCallback, useEffect, useState } from 'react';
import { BarChart3, FileText, LineChart, RefreshCw, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspaceIdentity } from '../hooks/useWorkspaceIdentity';
import {
  GUEST_READONLY_NOTICE,
  GUEST_SAMPLE_CAMPUS_INSIGHTS,
  GUEST_SAMPLE_SCHOOL,
} from '../lib/guestDemoData';
import {
  getDashboardCampusSummary,
  listSchoolProfiles,
  type DashboardCampusSummary,
} from '../services';
import { WeeklyDigestModal } from '../components/insights/WeeklyDigestModal';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyModuleState } from '../components/ui/EmptyModuleState';
import { MiniBarChart } from '../components/ui/MiniBarChart';
import { InsightsCardsSkeleton } from '../components/ui/Skeleton';
import { StatCard } from '../components/ui/StatCard';

export function InsightsPage() {
  const { school, user } = useAuth();
  const {
    activeRole,
    permissions,
    canMutateRealData,
    isPreviewActive,
    isGuestMode,
  } = useWorkspaceIdentity();

  const [summary, setSummary] = useState<DashboardCampusSummary | null>(null);
  const [memberBreakdown, setMemberBreakdown] = useState({
    students: 0,
    teachers: 0,
    staff: 0,
  });
  const [isLoading, setIsLoading] = useState(false);
  const [isDigestOpen, setIsDigestOpen] = useState(false);

  const loadInsights = useCallback(async () => {
    if (isGuestMode) {
      setSummary(GUEST_SAMPLE_CAMPUS_INSIGHTS.summary);
      setMemberBreakdown(GUEST_SAMPLE_CAMPUS_INSIGHTS.memberBreakdown);
      return;
    }
    if (!canMutateRealData || !school?.id) return;
    setIsLoading(true);
    const [sumRes, profRes] = await Promise.all([
      getDashboardCampusSummary({
        schoolId: school.id,
        role: activeRole,
        canAccessGrievances: permissions.canAccessGrievances,
        userId: user?.id ?? null,
        isSuperAdmin: permissions.isSuperAdmin,
      }),
      listSchoolProfiles(school.id),
    ]);
    setIsLoading(false);

    setSummary(sumRes);
    if (!profRes.error) {
      let students = 0;
      let teachers = 0;
      let staff = 0;
      for (const p of profRes.data) {
        if (p.account_status !== 'active') continue;
        if (p.role === 'student') students += 1;
        else if (p.role === 'teacher') teachers += 1;
        else staff += 1;
      }
      setMemberBreakdown({ students, teachers, staff });
    }
  }, [
    isGuestMode,
    canMutateRealData,
    school?.id,
    activeRole,
    permissions.canAccessGrievances,
    permissions.isSuperAdmin,
    user?.id,
  ]);

  useEffect(() => {
    void loadInsights();
  }, [loadInsights]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
            Campus Insights
          </h2>
          <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
            Real notice reach, survey participation, event RSVPs, and community activity
            for {isGuestMode ? GUEST_SAMPLE_SCHOOL.name : (school?.name ?? 'your school')}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setIsDigestOpen(true)}
            disabled={!canMutateRealData && !isGuestMode}
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            Export Weekly Digest
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadInsights()}
            isLoading={isLoading}
            disabled={!canMutateRealData && !isGuestMode}
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            Refresh
          </Button>
        </div>
      </div>

      {isGuestMode && (
        <div className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-3.5 py-2 text-xs text-cyan-800 dark:text-cyan-300">
          Sample campus insights preview &mdash; {GUEST_READONLY_NOTICE}
        </div>
      )}

      {isPreviewActive ? (
        <Card>
          <EmptyModuleState
            icon={LineChart}
            title="Authentication required"
            description="Sign in as Principal to view live school insights."
            statusLabel="Sign in required"
          />
        </Card>
      ) : isLoading && !summary ? (
        <InsightsCardsSkeleton />
      ) : (
        <>
          <div className="grid grid-cols-1 divide-y divide-zinc-200 overflow-hidden rounded-md border border-zinc-200 bg-white sm:grid-cols-3 sm:divide-x sm:divide-y-0 dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#111113]">
            <StatCard
              label="Active Students"
              value={String(memberBreakdown.students)}
              sublabel="Enrolled student profiles"
              icon={Users}
              monoValue
            />
            <StatCard
              label="Faculty & Staff"
              value={String(memberBreakdown.teachers + memberBreakdown.staff)}
              sublabel={`${memberBreakdown.teachers} teachers · ${memberBreakdown.staff} staff`}
              icon={Users}
              monoValue
            />
            <StatCard
              label="Active Channels"
              value={String(summary?.channelsCount ?? 0)}
              sublabel={`${summary?.discussionsCount ?? 0} total community posts`}
              icon={BarChart3}
              monoValue
            />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="overflow-hidden rounded-md border border-zinc-200 bg-white lg:col-span-6 dark:border-[#27272A] dark:bg-[#111113]">
              <div className="flex items-center gap-2 border-b border-zinc-200 px-3.5 py-2.5 dark:border-[#27272A]">
                <BarChart3 className="h-3.5 w-3.5 text-zinc-400" />
                <h3 className="text-xs font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                  Engagement Breakdown
                </h3>
              </div>
              <div className="p-3.5">
                <MiniBarChart
                  items={[
                    {
                      label: 'Notices Read',
                      value: summary?.noticesReadCount ?? 0,
                      tone: 'emerald',
                    },
                    {
                      label: 'Poll Votes',
                      value: summary?.pollVotesCount ?? 0,
                      tone: 'sky',
                    },
                    {
                      label: 'Event RSVPs',
                      value: summary?.eventRsvpsCount ?? 0,
                      tone: 'amber',
                    },
                  ]}
                  emptyCaption="Metrics update automatically as students and staff interact."
                />
              </div>
            </div>

            <div className="overflow-hidden rounded-md border border-zinc-200 bg-white lg:col-span-6 dark:border-[#27272A] dark:bg-[#111113]">
              <div className="flex items-center gap-2 border-b border-zinc-200 px-3.5 py-2.5 dark:border-[#27272A]">
                <LineChart className="h-3.5 w-3.5 text-zinc-400" />
                <h3 className="text-xs font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                  Campus Highlights
                </h3>
              </div>
              <div className="p-3.5">
                {summary && summary.recentActivities.length > 0 ? (
                  <ul className="divide-y divide-zinc-200 text-xs dark:divide-[#27272A]">
                    {summary.recentActivities.map((item) => (
                      <li key={item.id} className="py-2 first:pt-0 last:pb-0">
                        <div className="font-medium text-zinc-900 dark:text-[#FAFAFA]">
                          {item.title}
                        </div>
                        <div className="text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                          {item.subtitle}
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
                    No recent activity recorded in your school yet.
                  </p>
                )}
              </div>
            </div>
          </div>
        </>
      )}

      <WeeklyDigestModal
        isOpen={isDigestOpen}
        onClose={() => setIsDigestOpen(false)}
      />
    </div>
  );
}
