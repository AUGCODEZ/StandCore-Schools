import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronUp,
  EyeOff,
  Globe,
  Image as ImageIcon,
  MessageSquare,
  MessageSquarePlus,
  Plus,
  RefreshCw,
  ShieldCheck,
  Star,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspaceIdentity } from '../hooks/useWorkspaceIdentity';
import { cn } from '../lib/cn';
import { GUEST_READONLY_NOTICE } from '../lib/guestDemoData';
import { tabContentVariants } from '../lib/motion';
import {
  getFeedbackCategoryMeta,
  getFeedbackPriorityMeta,
  getFeedbackStatusMeta,
  listFeedbackFeed,
  toggleFeedbackVote,
  type FeedbackRecordBundle,
  type FeedbackReplyPublic,
} from '../services';
import type {
  FeedbackCategory,
  FeedbackPriority,
  FeedbackStatus,
} from '../types/database';
import { FeedbackDetailDrawer } from '../components/feedback/FeedbackDetailDrawer';
import { FeedbackSubmitModal } from '../components/feedback/FeedbackSubmitModal';
import { AnimatedTabs } from '../components/ui/AnimatedTabs';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyModuleState } from '../components/ui/EmptyModuleState';
import { MiniBarChart } from '../components/ui/MiniBarChart';
import { FeedbackListSkeleton } from '../components/ui/Skeleton';

const CATEGORY_TABS = [
  'All',
  'Feature Request',
  'UI Improvement',
  'Bug Report',
  'General Feedback',
] as const;

type CategoryTab = (typeof CATEGORY_TABS)[number];

const STATUS_FILTER_OPTIONS: ReadonlyArray<{
  value: 'all' | FeedbackStatus;
  label: string;
}> = [
  { value: 'all', label: 'All Statuses' },
  { value: 'open', label: 'Open' },
  { value: 'under_review', label: 'Under Review' },
  { value: 'planned', label: 'Planned' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'resolved', label: 'Resolved' },
];

function tabToCategory(tab: CategoryTab): FeedbackCategory | null {
  switch (tab) {
    case 'Feature Request':
      return 'feature_request';
    case 'UI Improvement':
      return 'ui_improvement';
    case 'Bug Report':
      return 'bug_report';
    case 'General Feedback':
      return 'general_feedback';
    case 'All':
    default:
      return null;
  }
}

export function FeedbackPage() {
  const { user } = useAuth();
  const {
    activeRole,
    permissions,
    isPreviewActive,
    isGuestMode,
    canMutateRealData,
  } = useWorkspaceIdentity();

  const usePreviewMode = !canMutateRealData && isPreviewActive;
  const isPlatformSuperAdmin = permissions.isSuperAdmin;

  const [bundles, setBundles] = useState<FeedbackRecordBundle[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [categoryTab, setCategoryTab] = useState<CategoryTab>('All');
  const [statusFilter, setStatusFilter] = useState<'all' | FeedbackStatus>('all');
  const [onlyMine, setOnlyMine] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const loadFeed = useCallback(async () => {
    if (isGuestMode) {
      setBundles([]);
      setErrorMessage(null);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setErrorMessage(null);

    const res = await listFeedbackFeed({
      userId: user?.id ?? null,
      role: activeRole,
      isSuperAdmin: isPlatformSuperAdmin,
      usePreviewMode,
    });

    setIsLoading(false);

    if (res.error) {
      setErrorMessage(res.error.message);
      return;
    }

    setBundles(res.data);
  }, [user?.id, activeRole, isGuestMode, isPlatformSuperAdmin, usePreviewMode]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  const counts = useMemo(() => {
    let open = 0;
    let planned = 0;
    let inProgress = 0;
    let resolved = 0;
    for (const { item } of bundles) {
      if (item.status === 'open' || item.status === 'under_review') open += 1;
      else if (item.status === 'planned') planned += 1;
      else if (item.status === 'in_progress') inProgress += 1;
      else if (item.status === 'resolved') resolved += 1;
    }
    return { open, planned, inProgress, resolved };
  }, [bundles]);

  const filteredBundles = useMemo(() => {
    const categoryMatch = tabToCategory(categoryTab);
    return bundles.filter(({ item }) => {
      if (categoryMatch && item.category !== categoryMatch) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (onlyMine && !item.is_mine) return false;
      return true;
    });
  }, [bundles, categoryTab, statusFilter, onlyMine]);

  const selectedBundle = useMemo(
    () =>
      selectedId
        ? bundles.find((b) => b.item.id === selectedId) ?? null
        : null,
    [bundles, selectedId],
  );

  const handleToggleVote = async (
    feedbackId: string,
    currentlyVoted: boolean,
  ) => {
    setErrorMessage(null);

    // Optimistic update
    setBundles((prev) =>
      prev.map((bundle) =>
        bundle.item.id === feedbackId
          ? {
              ...bundle,
              item: {
                ...bundle.item,
                has_voted: !currentlyVoted,
                upvote_count: Math.max(
                  0,
                  bundle.item.upvote_count + (currentlyVoted ? -1 : 1),
                ),
              },
            }
          : bundle,
      ),
    );

    const res = await toggleFeedbackVote({
      feedbackId,
      currentlyVoted,
      userId: user?.id ?? null,
      role: activeRole,
      usePreviewMode,
    });

    if (res.error) {
      // Revert optimistic state on failure
      setBundles((prev) =>
        prev.map((bundle) =>
          bundle.item.id === feedbackId
            ? {
                ...bundle,
                item: {
                  ...bundle.item,
                  has_voted: currentlyVoted,
                  upvote_count: Math.max(
                    0,
                    bundle.item.upvote_count + (currentlyVoted ? 1 : -1),
                  ),
                },
              }
            : bundle,
        ),
      );
      setErrorMessage(res.error.message);
    }
  };

  const handleTriageUpdated = (
    itemId: string,
    patch: {
      status: FeedbackStatus;
      priority: FeedbackPriority;
      updated_at: string;
    },
  ) => {
    setBundles((prev) =>
      prev.map((bundle) =>
        bundle.item.id === itemId
          ? {
              ...bundle,
              item: {
                ...bundle.item,
                status: patch.status,
                priority: patch.priority,
                updated_at: patch.updated_at,
              },
            }
          : bundle,
      ),
    );
  };

  const handleReplyPosted = (itemId: string, reply: FeedbackReplyPublic) => {
    setBundles((prev) =>
      prev.map((bundle) =>
        bundle.item.id === itemId
          ? {
              ...bundle,
              replies: [...bundle.replies, reply],
            }
          : bundle,
      ),
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
              Central App Feedback Centre
            </h2>
            {isPlatformSuperAdmin && (
              <Badge variant="emerald">Platform Super Admin</Badge>
            )}
          </div>
          <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
            Platform product feedback, feature voting, and StandCore roadmap
            updates. Separate from campus grievances.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadFeed()}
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
            onClick={() => setIsModalOpen(true)}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Submit Feedback
          </Button>
        </div>
      </div>

      {isGuestMode && (
        <p className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
          {GUEST_READONLY_NOTICE}
        </p>
      )}

      {/* Category Privacy & Platform Boundary Notice */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200/85 bg-white px-4 py-2.5 text-xs shadow-[0_1px_2px_rgba(9,9,11,0.03)] dark:border-white/[0.08] dark:bg-[#111113] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]">
        <div className="flex items-center gap-2.5">
          <ShieldCheck
            className="h-4 w-4 shrink-0 text-emerald-500"
            aria-hidden="true"
          />
          <span className="text-zinc-600 dark:text-[#A1A1AA]">
            Feature requests &amp; UI improvements are visible across StandCore
            without exposing user names or school identities. Bug reports &amp;
            general notes stay private to you and StandCore Platform Super Admins.
          </span>
        </div>
        {usePreviewMode && <Badge variant="neutral">Sample Mode</Badge>}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-8">
          <AnimatedTabs
            tabs={CATEGORY_TABS}
            activeTab={categoryTab}
            onChange={(tab) => setCategoryTab(tab)}
            ariaLabel="Feedback category filter"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              {STATUS_FILTER_OPTIONS.map((opt) => {
                const active = statusFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setStatusFilter(opt.value)}
                    className={cn(
                      'inline-flex min-h-11 cursor-pointer items-center rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors lg:min-h-0 lg:px-2',
                      active
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#18181B]',
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setOnlyMine((prev) => !prev)}
              aria-pressed={onlyMine}
              className={cn(
                'inline-flex min-h-11 cursor-pointer items-center rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors lg:min-h-0',
                onlyMine
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#18181B]',
              )}
            >
              My Submissions
            </button>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-md border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
            >
              {errorMessage}
            </div>
          )}

          <AnimatePresence mode="wait">
            <motion.div
              key={isLoading && bundles.length === 0 ? 'loading' : categoryTab}
              variants={tabContentVariants}
              initial="initial"
              animate="animate"
              exit="exit"
            >
              {isLoading && bundles.length === 0 ? (
                <FeedbackListSkeleton />
              ) : filteredBundles.length === 0 ? (
                <Card>
                  <EmptyModuleState
                    icon={MessageSquarePlus}
                    title="No feedback items match this view"
                    description="Use Submit Feedback to report a product bug, rate your experience, or request a new platform capability."
                  />
                </Card>
              ) : (
                <div className="divide-y divide-zinc-200 overflow-hidden rounded-md border border-zinc-200 bg-white dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#111113]">
                  {filteredBundles.map((bundle) => {
                const { item, replies, attachments } = bundle;
                const catMeta = getFeedbackCategoryMeta(item.category);
                const statusMeta = getFeedbackStatusMeta(item.status);
                const prioMeta = getFeedbackPriorityMeta(item.priority);

                return (
                  <div
                    key={item.id}
                    className={cn(
                      'flex items-start gap-3 px-4 py-3 transition-colors hover:bg-zinc-50 dark:hover:bg-[#18181B]',
                      selectedId === item.id && 'bg-zinc-50 dark:bg-[#18181B]',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        void handleToggleVote(item.id, item.has_voted)
                      }
                      aria-label={`Upvote ${item.title}`}
                      aria-pressed={item.has_voted}
                      className={cn(
                        'mt-0.5 flex min-h-11 w-11 shrink-0 cursor-pointer flex-col items-center justify-center rounded-md border py-1 font-mono text-[11px] tabular-nums transition-colors',
                        item.has_voted
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:border-zinc-300 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#A1A1AA] dark:hover:bg-zinc-800',
                      )}
                    >
                      <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{item.upvote_count}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className="min-h-11 min-w-0 flex-1 cursor-pointer space-y-1.5 text-left"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-zinc-800 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]">
                          {item.tracking_code}
                        </span>
                        <Badge variant="neutral">{catMeta.label}</Badge>
                        <Badge variant={statusMeta.badgeVariant}>
                          {statusMeta.label}
                        </Badge>
                        {item.priority !== 'medium' && (
                          <Badge variant={prioMeta.badgeVariant}>
                            {prioMeta.label}
                          </Badge>
                        )}
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] text-zinc-400 dark:text-zinc-500">
                          {catMeta.isPublicBoard ? (
                            <Globe className="h-2.5 w-2.5" aria-hidden="true" />
                          ) : (
                            <EyeOff className="h-2.5 w-2.5" aria-hidden="true" />
                          )}
                          {catMeta.isPublicBoard ? 'Board' : 'Private'}
                        </span>
                      </div>

                      <div className="text-xs font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
                        {item.title}
                      </div>

                      <p className="line-clamp-2 text-xs text-zinc-500 dark:text-[#A1A1AA]">
                        {item.description}
                      </p>

                      <div className="flex flex-wrap items-center gap-2.5 font-mono text-[10px] text-zinc-400 dark:text-zinc-500">
                        <span>{item.submitter_role}</span>
                        {item.school_code && <span>&middot; {item.school_code}</span>}
                        {item.rating !== null && (
                          <span className="inline-flex items-center gap-0.5 text-amber-500">
                            <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                            {item.rating}/5
                          </span>
                        )}
                        {attachments.length > 0 && (
                          <span className="inline-flex items-center gap-1">
                            <ImageIcon className="h-2.5 w-2.5" aria-hidden="true" />
                            Screenshot
                          </span>
                        )}
                        {replies.length > 0 && (
                          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                            <MessageSquare className="h-2.5 w-2.5" aria-hidden="true" />
                            {replies.length} Official{' '}
                            {replies.length === 1 ? 'Reply' : 'Replies'}
                          </span>
                        )}
                      </div>
                    </button>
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
                Roadmap Breakdown
              </h3>
            </div>
            <div className="p-3.5">
              <MiniBarChart
                items={[
                  { label: 'Open / Review', value: counts.open, tone: 'sky' },
                  { label: 'Planned', value: counts.planned, tone: 'slate' },
                  { label: 'In Progress', value: counts.inProgress, tone: 'amber' },
                  { label: 'Resolved', value: counts.resolved, tone: 'emerald' },
                ]}
                emptyCaption="Counts update directly from submitted feedback records."
              />
            </div>
          </div>
        </div>
      </div>

      <FeedbackSubmitModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onCreated={(created) => {
          setBundles((prev) => [created, ...prev]);
        }}
      />

      <FeedbackDetailDrawer
        bundle={selectedBundle}
        onClose={() => setSelectedId(null)}
        onToggleVote={(id, voted) => void handleToggleVote(id, voted)}
        onTriageUpdated={handleTriageUpdated}
        onReplyPosted={handleReplyPosted}
      />
    </div>
  );
}
