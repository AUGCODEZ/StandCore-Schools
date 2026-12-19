import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Printer, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useWorkspaceIdentity } from '../../hooks/useWorkspaceIdentity';
import { GUEST_SAMPLE_SCHOOL, GUEST_SAMPLE_THREADS } from '../../lib/guestDemoData';
import { modalBackdropVariants, modalContentVariants } from '../../lib/motion';
import { buildWeeklyDigest, type WeeklyDigestReport } from '../../lib/weeklyDigest';
import {
  getWeeklyCommunityPostCount,
  listGrievancesForRole,
  type GrievanceWithHistory,
} from '../../services';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Skeleton } from '../ui/Skeleton';

interface WeeklyDigestModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function WeeklyDigestModal({ isOpen, onClose }: WeeklyDigestModalProps) {
  const { school, user } = useAuth();
  const {
    activeRole,
    permissions,
    canMutateRealData,
    isGuestMode,
  } = useWorkspaceIdentity();

  const [grievances, setGrievances] = useState<GrievanceWithHistory[]>([]);
  const [communityPostsCount7d, setCommunityPostsCount7d] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [generatedAt, setGeneratedAt] = useState<Date>(() => new Date());

  const loadDigestData = useCallback(async () => {
    setGeneratedAt(new Date());
    setErrorMessage(null);

    if (isGuestMode) {
      const cutoffMs = Date.now() - 7 * 86_400_000;
      const sampleCount = GUEST_SAMPLE_THREADS.filter((t) => {
        const ts = Date.parse(t.created_at);
        return Number.isFinite(ts) && ts >= cutoffMs;
      }).length;
      setGrievances([]);
      setCommunityPostsCount7d(sampleCount);
      return;
    }

    if (!canMutateRealData || !school?.id) {
      setGrievances([]);
      setCommunityPostsCount7d(0);
      return;
    }

    setIsLoading(true);
    try {
      const [grRes, postsRes] = await Promise.all([
        listGrievancesForRole({
          role: activeRole,
          canAccessGrievances: permissions.canAccessGrievances,
          userId: user?.id ?? null,
          schoolId: school.id,
          useDemoFallback: false,
        }),
        getWeeklyCommunityPostCount(school.id, 7),
      ]);

      if (grRes.error && postsRes.error) {
        setErrorMessage('Unable to load weekly digest metrics.');
      }

      setGrievances(grRes.error ? [] : grRes.data);
      setCommunityPostsCount7d(postsRes.error ? 0 : postsRes.data);
    } finally {
      setIsLoading(false);
    }
  }, [
    activeRole,
    canMutateRealData,
    isGuestMode,
    permissions.canAccessGrievances,
    school?.id,
    user?.id,
  ]);

  useEffect(() => {
    if (!isOpen) return;
    void loadDigestData();
  }, [isOpen, loadDigestData]);

  // Hide the main #root shell during print so Chrome/Edge/Opera GX output only this digest.
  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;
    const rootEl = document.getElementById('root');
    rootEl?.classList.add('print:hidden');
    return () => {
      rootEl?.classList.remove('print:hidden');
    };
  }, [isOpen]);

  // Allow Escape key to close the digest modal cleanly.
  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const report: WeeklyDigestReport = useMemo(
    () =>
      buildWeeklyDigest({
        schoolName: isGuestMode ? GUEST_SAMPLE_SCHOOL.name : school?.name,
        schoolCode: isGuestMode
          ? GUEST_SAMPLE_SCHOOL.school_code
          : school?.school_code,
        grievances,
        communityPostsCount7d,
        canAccessGrievances: permissions.canAccessGrievances,
        now: generatedAt,
      }),
    [
      communityPostsCount7d,
      generatedAt,
      grievances,
      isGuestMode,
      permissions.canAccessGrievances,
      school?.name,
      school?.school_code,
    ],
  );

  const handlePrint = () => {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  };

  const modalContent = (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="weekly-digest-backdrop"
          variants={modalBackdropVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 backdrop-blur-[1px] sm:items-center sm:p-4 print:static print:inset-auto print:block print:bg-white print:p-0"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="weekly-digest-title"
            variants={modalContentVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl rounded-b-none border border-zinc-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl sm:max-h-[88dvh] sm:rounded-xl sm:pb-0 dark:border-[#27272A] dark:bg-[#111113] print:block print:max-h-none print:max-w-none print:overflow-visible print:rounded-none print:border-0 print:bg-white print:pb-0 print:text-zinc-950 print:shadow-none"
          >
            {/* Non-printable Action Bar */}
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-zinc-200 bg-zinc-50/80 px-4 py-3 sm:px-6 dark:border-[#27272A] dark:bg-[#09090B] print:hidden">
              <div className="min-w-0">
                <h2
                  id="weekly-digest-title"
                  className="truncate text-sm font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]"
                >
                  Weekly Digest Preview
                </h2>
                <p className="truncate font-mono text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                  Past 7 days &middot; Print-ready 1-page summary
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={handlePrint}
                  disabled={isLoading}
                >
                  <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Print / Save as PDF</span>
                </Button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close weekly digest"
                  className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-md p-1.5 text-zinc-400 transition-colors hover:bg-zinc-200/70 hover:text-zinc-900 sm:min-h-0 sm:min-w-0 dark:hover:bg-zinc-800 dark:hover:text-[#FAFAFA]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Scrollable & Printable Sheet Body */}
            <div className="flex-1 overflow-y-auto bg-white p-5 text-zinc-900 sm:p-7 dark:bg-[#111113] dark:text-[#FAFAFA] print:overflow-visible print:bg-white print:p-0 print:text-zinc-950">
              {errorMessage && (
                <p
                  role="alert"
                  className="mb-4 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 print:hidden"
                >
                  {errorMessage}
                </p>
              )}

              {/* Digest Document Header */}
              <div className="flex flex-col justify-between gap-2 border-b border-zinc-200 pb-4 sm:flex-row sm:items-end dark:border-[#27272A] print:border-zinc-300">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-[#A1A1AA] print:text-zinc-600">
                      StandCore Schools &middot; Weekly Campus Digest
                    </span>
                    {report.schoolCode && (
                      <span className="rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[10px] text-zinc-600 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#A1A1AA] print:border-zinc-300 print:bg-zinc-100 print:text-zinc-800">
                        {report.schoolCode}
                      </span>
                    )}
                    {isGuestMode && (
                      <Badge variant="neutral" className="print:hidden">
                        SAMPLE PREVIEW
                      </Badge>
                    )}
                  </div>
                  <h3 className="mt-1 text-lg font-semibold tracking-tight text-zinc-950 dark:text-[#FAFAFA] print:text-zinc-950">
                    {report.schoolName}
                  </h3>
                </div>

                <div className="text-left font-mono text-[11px] text-zinc-500 sm:text-right dark:text-[#A1A1AA] print:text-zinc-600">
                  <div className="font-medium text-zinc-800 dark:text-zinc-200 print:text-zinc-900">
                    {report.dateRangeLabel}
                  </div>
                  <div>Generated {report.generatedAtLabel}</div>
                </div>
              </div>

              {isLoading ? (
                <div className="mt-5 space-y-5" aria-busy="true" aria-label="Preparing weekly digest">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {[0, 1, 2, 3].map((idx) => (
                      <div
                        key={idx}
                        className="space-y-2 rounded-md border border-zinc-200 p-3 dark:border-[#27272A]"
                      >
                        <Skeleton className="h-3 w-20" />
                        <Skeleton className="h-6 w-12" />
                        <Skeleton className="h-2.5 w-24" />
                      </div>
                    ))}
                  </div>
                  <div className="space-y-2 rounded-md border border-zinc-200 p-4 dark:border-[#27272A]">
                    <Skeleton className="h-4 w-36" />
                    <Skeleton className="h-3.5 w-full" />
                    <Skeleton className="h-3.5 w-5/6" />
                  </div>
                </div>
              ) : (
                <div className="mt-5 space-y-5">
                  {/* Top 4 Metrics */}
                  <div className="grid break-inside-avoid grid-cols-2 divide-y divide-zinc-200 overflow-hidden rounded-md border border-zinc-200 bg-zinc-50/40 sm:grid-cols-4 sm:divide-x sm:divide-y-0 dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#09090B]/60 print:divide-zinc-300 print:border-zinc-300 print:bg-white">
                    <div className="p-3.5">
                      <div className="text-[11px] font-medium text-zinc-500 dark:text-[#A1A1AA] print:text-zinc-600">
                        Total Submitted
                      </div>
                      <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-zinc-950 dark:text-[#FAFAFA] print:text-zinc-950">
                        {report.totalSubmitted}
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-zinc-500 dark:text-[#A1A1AA] print:text-zinc-600">
                        {report.grievancesSubmitted7d} grievances &middot; {report.communityPosts7d} posts
                      </div>
                    </div>

                    <div className="p-3.5">
                      <div className="text-[11px] font-medium text-zinc-500 dark:text-[#A1A1AA] print:text-zinc-600">
                        Resolved (7d)
                      </div>
                      <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-zinc-950 dark:text-[#FAFAFA] print:text-zinc-950">
                        {report.resolvedCount}
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-zinc-500 dark:text-[#A1A1AA] print:text-zinc-600">
                        Marked resolved
                      </div>
                    </div>

                    <div className="p-3.5">
                      <div className="text-[11px] font-medium text-zinc-500 dark:text-[#A1A1AA] print:text-zinc-600">
                        Open / In Review
                      </div>
                      <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-zinc-950 dark:text-[#FAFAFA] print:text-zinc-950">
                        {report.openCount}
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-zinc-500 dark:text-[#A1A1AA] print:text-zinc-600">
                        Active queue
                      </div>
                    </div>

                    <div className="p-3.5">
                      <div className="text-[11px] font-medium text-zinc-500 dark:text-[#A1A1AA] print:text-zinc-600">
                        Avg Resolution
                      </div>
                      <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-zinc-950 dark:text-[#FAFAFA] print:text-zinc-950">
                        {report.averageResolutionLabel}
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-zinc-500 dark:text-[#A1A1AA] print:text-zinc-600">
                        Past 7 days
                      </div>
                    </div>
                  </div>

                  {!report.hasGrievanceAccess && (
                    <div className="rounded-md border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-[11px] text-zinc-600 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#A1A1AA] print:border-zinc-300 print:bg-zinc-50 print:text-zinc-700">
                      Grievance queue access is not enabled on this profile. Category and unresolved grievance metrics require queue authorization.
                    </div>
                  )}

                  {/* Top Concerns / Categories Breakdown */}
                  <section className="break-inside-avoid rounded-md border border-zinc-200 bg-white dark:border-[#27272A] dark:bg-[#09090B]/40 print:border-zinc-300 print:bg-white">
                    <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-2.5 dark:border-[#27272A] print:border-zinc-300">
                      <h4 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-700 dark:text-zinc-200 print:text-zinc-900">
                        Top Concerns &amp; Categories (7d)
                      </h4>
                      <span className="font-mono text-[11px] tabular-nums text-zinc-500 dark:text-[#A1A1AA] print:text-zinc-600">
                        {report.grievancesSubmitted7d} total
                      </span>
                    </div>

                    {report.categories.length === 0 ? (
                      <p className="px-4 py-5 text-xs text-zinc-500 dark:text-[#A1A1AA] print:text-zinc-600">
                        No categorized grievance reports submitted during this 7-day window.
                      </p>
                    ) : (
                      <div className="divide-y divide-zinc-100 dark:divide-[#27272A]/80 print:divide-zinc-200">
                        {report.categories.map((cat) => (
                          <div
                            key={cat.category}
                            className="grid grid-cols-12 items-center gap-3 px-4 py-2.5 text-xs"
                          >
                            <div className="col-span-5 truncate font-medium text-zinc-800 dark:text-zinc-200 print:text-zinc-900">
                              {cat.label}
                            </div>
                            <div className="col-span-4">
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800 print:bg-zinc-200">
                                <div
                                  style={{ width: `${Math.max(4, cat.sharePct)}%` }}
                                  className="h-full rounded-full bg-zinc-800 dark:bg-emerald-500 print:bg-zinc-900"
                                />
                              </div>
                            </div>
                            <div className="col-span-3 text-right font-mono text-[11px] tabular-nums text-zinc-600 dark:text-zinc-300 print:text-zinc-800">
                              {cat.count} ({cat.sharePct}%)
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* Highlighted Open Items */}
                  <section className="break-inside-avoid rounded-md border border-zinc-200 bg-white dark:border-[#27272A] dark:bg-[#09090B]/40 print:border-zinc-300 print:bg-white">
                    <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-2.5 dark:border-[#27272A] print:border-zinc-300">
                      <h4 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-700 dark:text-zinc-200 print:text-zinc-900">
                        Oldest Unresolved Items (Top 5)
                      </h4>
                      <span className="font-mono text-[11px] tabular-nums text-zinc-500 dark:text-[#A1A1AA] print:text-zinc-600">
                        {report.oldestOpenItems.length} shown
                      </span>
                    </div>

                    {report.oldestOpenItems.length === 0 ? (
                      <p className="px-4 py-5 text-xs text-zinc-500 dark:text-[#A1A1AA] print:text-zinc-600">
                        No open or in-review items currently pending.
                      </p>
                    ) : (
                      <div className="divide-y divide-zinc-100 dark:divide-[#27272A]/80 print:divide-zinc-200">
                        {report.oldestOpenItems.map((item) => (
                          <div
                            key={item.id}
                            className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
                          >
                            <div className="flex min-w-0 flex-1 items-center gap-2">
                              <span className="shrink-0 rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-700 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-300 print:border-zinc-300 print:bg-zinc-100 print:text-zinc-900">
                                {item.trackingCode}
                              </span>
                              <span className="truncate font-medium text-zinc-900 dark:text-[#FAFAFA] print:text-zinc-950">
                                {item.title}
                              </span>
                            </div>

                            <div className="flex shrink-0 items-center gap-2">
                              <span className="rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[10px] text-zinc-600 dark:border-[#27272A] dark:bg-[#18181B] dark:text-zinc-300 print:border-zinc-300 print:bg-white print:text-zinc-800">
                                {item.statusLabel}
                              </span>
                              <span className="w-16 text-right font-mono text-[11px] tabular-nums text-zinc-500 dark:text-[#A1A1AA] print:text-zinc-700">
                                {item.daysOpen === 0 ? 'Today' : `${item.daysOpen}d open`}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  <footer className="flex items-center justify-between border-t border-zinc-200 pt-3 font-mono text-[10px] text-zinc-400 dark:border-[#27272A] dark:text-zinc-500 print:border-zinc-300 print:text-zinc-600">
                    <span>StandCore Schools &middot; Confidential Leadership Summary</span>
                    <span>Scope: {report.schoolCode ?? 'CAMPUS'}</span>
                  </footer>
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
}
