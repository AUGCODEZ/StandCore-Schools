import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronDown,
  ChevronRight,
  EyeOff,
  Lock,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspaceIdentity } from '../hooks/useWorkspaceIdentity';
import { cn } from '../lib/cn';
import { GUEST_READONLY_NOTICE } from '../lib/guestDemoData';
import { consumeNewGrievanceIntent } from '../lib/workspaceIntents';
import { tabContentVariants } from '../lib/motion';
import {
  getGrievanceCategoryLabel,
  getGrievanceStatusMeta,
  listGrievancesForRole,
  subscribeDemoGrievances,
  type GrievanceWithHistory,
} from '../services';
import type { GrievanceStatus } from '../types/database';
import { GrievanceDetailDrawer } from '../components/grievances/GrievanceDetailDrawer';
import { GrievanceIntakeModal } from '../components/grievances/GrievanceIntakeModal';
import {
  formatGrievanceTimestamp,
  GrievanceTimeline,
} from '../components/grievances/GrievanceTimeline';
import { AnimatedTabs } from '../components/ui/AnimatedTabs';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyModuleState } from '../components/ui/EmptyModuleState';
import { MiniBarChart } from '../components/ui/MiniBarChart';
import { GrievanceListSkeleton } from '../components/ui/Skeleton';

const STUDENT_TABS = ['All', 'Submitted', 'In Progress', 'Resolved'] as const;
const STAFF_TABS = [
  'All',
  'Submitted',
  'In Progress',
  'Resolved',
  'Closed',
] as const;

type FilterTab = (typeof STAFF_TABS)[number];

function matchesStatusTab(status: GrievanceStatus, tab: FilterTab): boolean {
  switch (tab) {
    case 'All':
      return true;
    case 'Submitted':
      return status === 'submitted';
    case 'In Progress':
      return status === 'in_progress';
    case 'Resolved':
      return status === 'resolved';
    case 'Closed':
      return status === 'invalid_closed';
  }
}

export function GrievancesPage() {
  const { user, school } = useAuth();
  const {
    activeRole,
    permissions,
    isPreviewActive,
    isGuestMode,
    canMutateRealData,
  } = useWorkspaceIdentity();

  const isStudent = activeRole === 'student';
  const tabs = isStudent ? STUDENT_TABS : STAFF_TABS;
  const [activeTab, setActiveTab] = useState<FilterTab>('All');
  const [items, setItems] = useState<GrievanceWithHistory[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isIntakeOpen, setIsIntakeOpen] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [selectedDrawerItemId, setSelectedDrawerItemId] = useState<string | null>(
    null,
  );

  const useDemoFallback = !canMutateRealData && isPreviewActive;

  useEffect(() => {
    if (isStudent && activeTab === 'Closed') {
      setActiveTab('All');
    }
  }, [isStudent, activeTab]);

  const loadGrievances = useCallback(async () => {
    if (isGuestMode) {
      setItems([]);
      setLoadError(null);
      setIsLoading(false);
      return;
    }
    if (
      activeRole === 'teacher' ||
      activeRole === 'super_admin' ||
      (activeRole !== 'student' && !permissions.canAccessGrievances)
    ) {
      setItems([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setLoadError(null);

    const res = await listGrievancesForRole({
      role: activeRole,
      canAccessGrievances: permissions.canAccessGrievances,
      userId: user?.id ?? null,
      schoolId: school?.id ?? null,
      useDemoFallback,
    });

    setIsLoading(false);

    if (res.error) {
      setLoadError(res.error.message);
      return;
    }

    setItems(res.data);
  }, [
    activeRole,
    permissions.canAccessGrievances,
    user?.id,
    school?.id,
    useDemoFallback,
  ]);

  useEffect(() => {
    void loadGrievances();
  }, [loadGrievances]);

  useEffect(() => {
    if (!useDemoFallback) return;
    return subscribeDemoGrievances(() => {
      void loadGrievances();
    });
  }, [useDemoFallback, loadGrievances]);

  useEffect(() => {
    if (!canMutateRealData || isGuestMode) return;
    if (consumeNewGrievanceIntent()) {
      setIsIntakeOpen(true);
    }
    const handleIntent = () => {
      consumeNewGrievanceIntent();
      setIsIntakeOpen(true);
    };
    window.addEventListener('standcore:new-grievance', handleIntent);
    return () =>
      window.removeEventListener('standcore:new-grievance', handleIntent);
  }, [canMutateRealData, isGuestMode]);

  const counts = useMemo(() => {
    let submitted = 0;
    let inProgress = 0;
    let resolved = 0;
    let closed = 0;
    for (const item of items) {
      if (item.grievance.status === 'submitted') submitted += 1;
      else if (item.grievance.status === 'in_progress') inProgress += 1;
      else if (item.grievance.status === 'resolved') resolved += 1;
      else if (item.grievance.status === 'invalid_closed') closed += 1;
    }
    return { submitted, inProgress, resolved, closed };
  }, [items]);

  const filteredItems = useMemo(
    () => items.filter((item) => matchesStatusTab(item.grievance.status, activeTab)),
    [items, activeTab],
  );

  const selectedDrawerItem = useMemo(
    () =>
      selectedDrawerItemId
        ? items.find((i) => i.grievance.id === selectedDrawerItemId) ?? null
        : null,
    [items, selectedDrawerItemId],
  );

  if (activeRole === 'teacher' || activeRole === 'super_admin') {
    return (
      <Card className="mx-auto max-w-xl space-y-2.5">
        <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
          <Lock className="h-4 w-4" aria-hidden="true" />
          <h2 className="text-sm font-semibold tracking-tight">Restricted</h2>
        </div>
        <p className="text-xs leading-relaxed text-zinc-500 dark:text-[#A1A1AA]">
          Student grievance records are isolated to submitting students and
          authorized school support or leadership staff.
        </p>
      </Card>
    );
  }

  if (activeRole !== 'student' && !permissions.canAccessGrievances) {
    return (
      <Card className="mx-auto max-w-xl space-y-2.5">
        <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
          <Lock className="h-4 w-4" aria-hidden="true" />
          <h2 className="text-sm font-semibold tracking-tight">
            Permission Required
          </h2>
        </div>
        <p className="text-xs leading-relaxed text-zinc-500 dark:text-[#A1A1AA]">
          Grievance queue access requires{' '}
          <code className="font-mono text-zinc-900 dark:text-[#FAFAFA]">
            can_access_grievances = true
          </code>{' '}
          on your verified profile. Contact your principal or super admin.
        </p>
      </Card>
    );
  }

  const heading = isStudent
    ? 'My Grievances'
    : activeRole === 'counsellor'
      ? 'Case Queue'
      : activeRole === 'principal'
        ? 'Grievance Oversight'
        : 'Grievance Queue';

  const subtitle = isStudent
    ? 'Private grievance submissions and live resolution updates.'
    : activeRole === 'administrator'
      ? 'School-scoped operational grievance intake and triage (non-sensitive cases).'
      : 'School-scoped grievance intake, restricted oversight, and resolution tracking.';

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
            {heading}
          </h2>
          <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">{subtitle}</p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadGrievances()}
            isLoading={isLoading}
            loadingText="Refreshing"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            Refresh
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={isGuestMode}
            onClick={() => setIsIntakeOpen(true)}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {isStudent ? 'New Grievance' : 'New Report'}
          </Button>
        </div>
      </div>

      {isGuestMode && (
        <p className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
          Guest Preview keeps real student grievance records completely hidden.{' '}
          {GUEST_READONLY_NOTICE}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200/85 bg-white px-4 py-2.5 text-xs shadow-[0_1px_2px_rgba(9,9,11,0.03)] dark:border-white/[0.08] dark:bg-[#111113] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]">
        <div className="flex items-center gap-2.5">
          <ShieldCheck
            className="h-4 w-4 shrink-0 text-emerald-500"
            aria-hidden="true"
          />
          <span className="text-zinc-600 dark:text-[#A1A1AA]">
            {isStudent
              ? 'Submissions stay private between you and authorized student support staff, even when sent anonymously.'
              : activeRole === 'administrator'
                ? 'Sensitive categories are routed directly to your school Principal and Counsellor.'
                : 'Confidential reports are visible only to authorized support leadership with a full activity timeline.'}
          </span>
        </div>
        {useDemoFallback && (
          <Badge variant="neutral">Sample Mode</Badge>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-8">
          <AnimatedTabs
            tabs={tabs}
            activeTab={activeTab}
            onChange={(tab) => setActiveTab(tab as FilterTab)}
            ariaLabel="Grievance status filter"
          />

          {loadError && (
            <div
              role="alert"
              className="rounded-md border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
            >
              {loadError}
            </div>
          )}

          <AnimatePresence mode="wait">
            <motion.div
              key={isLoading && items.length === 0 ? 'loading' : activeTab}
              variants={tabContentVariants}
              initial="initial"
              animate="animate"
              exit="exit"
            >
              {isLoading && items.length === 0 ? (
                <GrievanceListSkeleton />
              ) : filteredItems.length === 0 ? (
                <Card>
                  <EmptyModuleState
                    icon={ShieldAlert}
                    title={`No ${activeTab === 'All' ? '' : `${activeTab.toLowerCase()} `}grievances`}
                    description={
                      isStudent
                        ? 'Use + New Grievance or /report inside Relay AI to submit a tracked report.'
                        : 'No grievances match this status filter.'
                    }
                  />
                </Card>
              ) : (
                <div className="divide-y divide-zinc-200 overflow-hidden rounded-md border border-zinc-200 bg-white dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#111113]">
                  {filteredItems.map((item) => {
                const { grievance, history } = item;
                const statusMeta = getGrievanceStatusMeta(grievance.status);
                const isExpanded = Boolean(expandedIds[grievance.id]);
                const showRestrictedTag =
                  grievance.is_sensitive &&
                  (activeRole === 'principal' || activeRole === 'counsellor');

                return (
                  <div key={grievance.id} className="transition-colors">
                    <button
                      type="button"
                      onClick={() =>
                        isStudent
                          ? toggleExpand(grievance.id)
                          : setSelectedDrawerItemId(grievance.id)
                      }
                      className={cn(
                        'flex min-h-11 w-full cursor-pointer items-start justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-zinc-50 dark:hover:bg-[#18181B]',
                        selectedDrawerItemId === grievance.id &&
                          'bg-zinc-50 dark:bg-[#18181B]',
                      )}
                    >
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-zinc-800 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]">
                            {grievance.tracking_code}
                          </span>
                          <Badge variant={statusMeta.badgeVariant}>
                            {statusMeta.label}
                          </Badge>
                          <Badge variant="neutral">
                            {getGrievanceCategoryLabel(grievance.category)}
                          </Badge>
                          {grievance.is_anonymous && (
                            <Badge variant="neutral">
                              <EyeOff className="h-3 w-3" aria-hidden="true" />
                              Anonymous
                            </Badge>
                          )}
                          {showRestrictedTag && (
                            <Badge variant="amber">
                              <Lock className="h-3 w-3" aria-hidden="true" />
                              Restricted
                            </Badge>
                          )}
                        </div>

                        <div className="text-xs font-medium text-zinc-900 dark:text-[#FAFAFA]">
                          {grievance.title}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] text-zinc-400 dark:text-zinc-500">
                          <span>
                            Filed {formatGrievanceTimestamp(grievance.created_at)}
                          </span>
                          <span>&middot;</span>
                          <span>
                            {history.length}{' '}
                            {history.length === 1 ? 'event' : 'events'}
                          </span>
                        </div>
                      </div>

                      <div className="mt-1 shrink-0 text-zinc-400 dark:text-zinc-500">
                        {isStudent ? (
                          isExpanded ? (
                            <ChevronDown className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <ChevronRight className="h-4 w-4" aria-hidden="true" />
                          )
                        ) : (
                          <ChevronRight className="h-4 w-4" aria-hidden="true" />
                        )}
                      </div>
                    </button>

                    {isStudent && isExpanded && (
                      <div className="space-y-3 border-t border-zinc-200 bg-zinc-50/60 px-4 py-3 dark:border-[#27272A] dark:bg-[#09090B]">
                        <div className="space-y-1">
                          <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                            Description
                          </div>
                          <p className="whitespace-pre-wrap text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                            {grievance.description}
                          </p>
                        </div>

                        <div className="space-y-2 border-t border-zinc-200 pt-2.5 dark:border-[#27272A]">
                          <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                            Status Timeline
                          </div>
                          <GrievanceTimeline history={history} />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="lg:col-span-4">
          <div className="overflow-hidden rounded-md border border-zinc-200 bg-white dark:border-[#27272A] dark:bg-[#111113]">
            <div className="border-b border-zinc-200 px-3.5 py-2.5 dark:border-[#27272A]">
              <h3 className="text-xs font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
                Status Breakdown
              </h3>
            </div>
            <div className="p-3.5">
              <MiniBarChart
                items={[
                  { label: 'Submitted', value: counts.submitted, tone: 'sky' },
                  { label: 'In Progress', value: counts.inProgress, tone: 'amber' },
                  { label: 'Resolved', value: counts.resolved, tone: 'emerald' },
                  ...(!isStudent
                    ? [
                        {
                          label: 'Invalid / Closed',
                          value: counts.closed,
                          tone: 'slate' as const,
                        },
                      ]
                    : []),
                ]}
                emptyCaption="No grievance records found for your role scope yet."
              />
            </div>
          </div>
        </div>
      </div>

      <GrievanceIntakeModal
        isOpen={isIntakeOpen}
        onClose={() => setIsIntakeOpen(false)}
        onSubmitted={(created) => {
          setItems((prev) => {
            if (prev.some((row) => row.grievance.id === created.grievance.id)) {
              return prev;
            }
            return [created, ...prev];
          });
        }}
      />

      {!isStudent && (
        <GrievanceDetailDrawer
          item={selectedDrawerItem}
          onClose={() => setSelectedDrawerItemId(null)}
          onUpdated={(updated) => {
            setItems((prev) =>
              prev.map((row) =>
                row.grievance.id === updated.grievance.id ? updated : row,
              ),
            );
          }}
        />
      )}
    </div>
  );
}
