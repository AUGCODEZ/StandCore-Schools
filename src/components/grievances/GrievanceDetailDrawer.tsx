import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, EyeOff, Lock, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useWorkspaceIdentity } from '../../hooks/useWorkspaceIdentity';
import { cn } from '../../lib/cn';
import {
  feedbackVariants,
  modalBackdropVariants,
  rightDrawerVariants,
} from '../../lib/motion';
import {
  getGrievanceCategoryLabel,
  getGrievanceStatusMeta,
  GRIEVANCE_STATUS_OPTIONS,
  type GrievanceWithHistory,
  updateGrievanceStatus,
} from '../../services';
import type { GrievanceStatus } from '../../types/database';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { formatGrievanceTimestamp, GrievanceTimeline } from './GrievanceTimeline';

interface GrievanceDetailDrawerProps {
  item: GrievanceWithHistory | null;
  onClose: () => void;
  onUpdated: (updated: GrievanceWithHistory) => void;
}

/**
 * Staff side drawer for reviewing grievance details, transitioning status
 * (`submitted -> in_progress -> resolved -> invalid_closed`), and recording history notes.
 */
export function GrievanceDetailDrawer({
  item,
  onClose,
  onUpdated,
}: GrievanceDetailDrawerProps) {
  const { user } = useAuth();
  const { activeRole, isPreviewActive, canMutateRealData } = useWorkspaceIdentity();

  const [selectedStatus, setSelectedStatus] = useState<GrievanceStatus>(
    item?.grievance.status ?? 'submitted',
  );
  const [resolutionNote, setResolutionNote] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);

  useEffect(() => {
    if (item) {
      setSelectedStatus(item.grievance.status);
      setResolutionNote('');
      setSaveError(null);
      setSaveSuccess(false);
    }
  }, [item?.grievance.id, item?.grievance.status]);

  const showRestrictedTag =
    Boolean(item?.grievance.is_sensitive) &&
    (activeRole === 'principal' || activeRole === 'counsellor');

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!item) return;

    setSaveError(null);
    setSaveSuccess(false);
    setIsSaving(true);

    const result = await updateGrievanceStatus({
      grievance: item.grievance,
      nextStatus: selectedStatus,
      note: resolutionNote,
      actorId: user?.id ?? null,
      useDemoFallback: !canMutateRealData && isPreviewActive,
    });

    setIsSaving(false);

    if (result.error) {
      setSaveError(result.error.message);
      return;
    }

    setResolutionNote('');
    setSaveSuccess(true);
    onUpdated(result.data);
    globalThis.setTimeout(() => setSaveSuccess(false), 1800);
  };

  return (
    <AnimatePresence>
      {item && (
        <motion.div
          variants={modalBackdropVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label={`Grievance ${item.grievance.tracking_code}`}
        >
          <div className="flex-1" onClick={onClose} aria-hidden="true" />
          <motion.aside
            variants={rightDrawerVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="flex h-dvh w-full max-w-none flex-col border-l border-zinc-200 bg-white pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] shadow-2xl sm:max-w-md sm:pt-0 sm:pb-0 dark:border-[#27272A] dark:bg-[#111113]"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-[#27272A]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                  {item.grievance.tracking_code}
                </span>
                <Badge
                  variant={getGrievanceStatusMeta(item.grievance.status).badgeVariant}
                >
                  {getGrievanceStatusMeta(item.grievance.status).label}
                </Badge>
                {showRestrictedTag && (
                  <Badge variant="amber">
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    Restricted
                  </Badge>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close drawer"
                className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900 sm:min-h-0 sm:min-w-0 dark:hover:bg-[#18181B] dark:hover:text-[#FAFAFA]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Scrollable Content */}
            <div className="flex-1 space-y-4 overflow-y-auto p-4">
              <div className="space-y-2">
                <h3 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
                  {item.grievance.title}
                </h3>
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                  <Badge variant="neutral">
                    {getGrievanceCategoryLabel(item.grievance.category)}
                  </Badge>
                  {item.grievance.is_anonymous && (
                    <Badge variant="neutral">
                      <EyeOff className="h-3 w-3" aria-hidden="true" />
                      Anonymous
                    </Badge>
                  )}
                </div>
                <p className="font-mono text-[10px] text-zinc-400 dark:text-zinc-500">
                  Filed {formatGrievanceTimestamp(item.grievance.created_at)}
                </p>
              </div>

              <div className="rounded-md border border-zinc-200 bg-zinc-50/70 p-3 dark:border-[#27272A] dark:bg-[#09090B]">
                <div className="mb-1 font-mono text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                  Description
                </div>
                <p className="whitespace-pre-wrap text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                  {item.grievance.description}
                </p>
              </div>

              {/* Status & Resolution Form */}
              <form
                onSubmit={(e) => void handleSave(e)}
                className="space-y-3 rounded-md border border-zinc-200 bg-zinc-50/50 p-3 dark:border-[#27272A] dark:bg-[#09090B]"
              >
                <div className="space-y-1.5">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                    Update Status
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {GRIEVANCE_STATUS_OPTIONS.map((opt) => {
                      const active = selectedStatus === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setSelectedStatus(opt.value)}
                          className={cn(
                            'cursor-pointer rounded-md border px-2.5 py-1.5 text-left text-xs font-medium transition-colors',
                            active
                              ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                              : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#18181B]',
                          )}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="grievance-resolution-note"
                    className="block font-mono text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500"
                  >
                    Resolution / Triage Note
                  </label>
                  <textarea
                    id="grievance-resolution-note"
                    rows={3}
                    value={resolutionNote}
                    onChange={(e) => setResolutionNote(e.target.value)}
                    placeholder="Record investigation steps or resolution outcome..."
                    className="w-full rounded-md border border-zinc-200 bg-white px-2.5 py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600"
                  />
                </div>

                <AnimatePresence>
                  {saveError && (
                    <motion.p
                      role="alert"
                      variants={feedbackVariants}
                      initial="hidden"
                      animate="visible"
                      exit="exit"
                      className="overflow-hidden rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                    >
                      {saveError}
                    </motion.p>
                  )}
                  {saveSuccess && (
                    <motion.p
                      variants={feedbackVariants}
                      initial="hidden"
                      animate="visible"
                      exit="exit"
                      className="flex items-center gap-1.5 overflow-hidden text-xs text-emerald-600 dark:text-emerald-400"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      Status update logged to grievance_history.
                    </motion.p>
                  )}
                </AnimatePresence>

                <div className="flex justify-end">
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    isLoading={isSaving}
                    loadingText="Saving"
                    disabled={
                      selectedStatus === item.grievance.status &&
                      !resolutionNote.trim()
                    }
                  >
                    Save Update
                  </Button>
                </div>
              </form>

              {/* History Timeline */}
              <div className="space-y-2.5">
                <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                  Audit Timeline ({item.history.length})
                </div>
                <GrievanceTimeline history={item.history} />
              </div>
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
