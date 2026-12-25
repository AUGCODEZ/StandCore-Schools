import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Copy, EyeOff, Lock, ShieldAlert, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useWorkspaceIdentity } from '../../hooks/useWorkspaceIdentity';
import {
  feedbackVariants,
  modalBackdropVariants,
  modalContentVariants,
} from '../../lib/motion';
import {
  getGrievanceCategoryLabel,
  GRIEVANCE_CATEGORIES,
  isSensitiveGrievanceCategory,
  submitGrievance,
  type GrievanceWithHistory,
} from '../../services';
import type { GrievanceCategory } from '../../types/database';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Switch } from '../ui/Switch';

interface GrievanceIntakeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmitted: (created: GrievanceWithHistory) => void;
}

/**
 * Institutional modal for submitting named or anonymous school grievances.
 * Computes client-side SHA-256 `reporter_hash`, auto-flags sensitive categories,
 * and returns a generated `SC-XXXX` tracking confirmation screen.
 */
export function GrievanceIntakeModal({
  isOpen,
  onClose,
  onSubmitted,
}: GrievanceIntakeModalProps) {
  const { user, school, activeAcademicYear } = useAuth();
  const { isPreviewActive, canMutateRealData } = useWorkspaceIdentity();

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<GrievanceCategory>('school_facilities');
  const [description, setDescription] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmedResult, setConfirmedResult] = useState<{
    trackingCode: string;
    category: GrievanceCategory;
    isAnonymous: boolean;
    isSensitive: boolean;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const isSensitive = isSensitiveGrievanceCategory(category);

  const resetAndClose = () => {
    setTitle('');
    setCategory('school_facilities');
    setDescription('');
    setIsAnonymous(false);
    setErrorMessage(null);
    setConfirmedResult(null);
    setCopiedCode(false);
    onClose();
  };

  const handleCopyCode = async () => {
    if (!confirmedResult) return;
    try {
      await navigator.clipboard.writeText(confirmedResult.trackingCode);
      setCopiedCode(true);
      globalThis.setTimeout(() => setCopiedCode(false), 1600);
    } catch {
      // Ignore clipboard permission errors.
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setIsSubmitting(true);

    const result = await submitGrievance({
      title,
      category,
      description,
      isAnonymous,
      schoolId: school?.id ?? null,
      academicYearId: activeAcademicYear?.id ?? null,
      userId: user?.id ?? null,
      useDemoFallback: !canMutateRealData && isPreviewActive,
    });

    setIsSubmitting(false);

    if (result.error) {
      setErrorMessage(result.error.message);
      return;
    }

    onSubmitted({
      grievance: result.data.grievance,
      history: [result.data.historyEntry],
    });

    setConfirmedResult({
      trackingCode: result.data.trackingCode,
      category: result.data.grievance.category,
      isAnonymous: result.data.grievance.is_anonymous,
      isSensitive: result.data.grievance.is_sensitive,
    });
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          variants={modalBackdropVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-[1px] sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="grievance-modal-title"
          onClick={resetAndClose}
        >
          <motion.div
            variants={modalContentVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl rounded-b-none border border-zinc-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-xl sm:max-h-[85dvh] sm:rounded-md sm:pb-0 dark:border-[#27272A] dark:bg-[#111113]"
          >
            <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-[#27272A]">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-emerald-500" aria-hidden="true" />
                <h3
                  id="grievance-modal-title"
                  className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]"
                >
                  {confirmedResult ? 'Grievance Recorded' : 'Submit Grievance'}
                </h3>
              </div>

              <button
                type="button"
                onClick={resetAndClose}
                aria-label="Close modal"
                className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900 sm:min-h-0 sm:min-w-0 dark:hover:bg-[#18181B] dark:hover:text-[#FAFAFA]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {confirmedResult ? (
              <div className="space-y-4 p-4">
                <div className="rounded-md border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-500/30 dark:bg-emerald-500/10">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    Tracking Code
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-3">
                    <span className="font-mono text-xl font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
                      {confirmedResult.trackingCode}
                    </span>
                    <Button variant="secondary" size="sm" onClick={() => void handleCopyCode()}>
                      {copiedCode ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-500" aria-hidden="true" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" aria-hidden="true" />
                          Copy Code
                        </>
                      )}
                    </Button>
                  </div>
                  <p className="mt-2 text-xs text-zinc-600 dark:text-[#A1A1AA]">
                    Reference <code className="font-mono">{confirmedResult.trackingCode}</code> in{' '}
                    <span className="font-medium text-zinc-800 dark:text-[#FAFAFA]">My Grievances</span>{' '}
                    or tag <code className="font-mono">@{confirmedResult.trackingCode}</code> in Relay AI.
                  </p>
                </div>

                <div className="grid grid-cols-1 divide-y divide-zinc-200 overflow-hidden rounded-md border border-zinc-200 sm:grid-cols-3 sm:divide-x sm:divide-y-0 dark:divide-[#27272A] dark:border-[#27272A]">
                  <div className="px-3 py-2">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                      Category
                    </div>
                    <div className="mt-0.5 text-xs font-medium text-zinc-800 dark:text-[#FAFAFA]">
                      {getGrievanceCategoryLabel(confirmedResult.category)}
                    </div>
                  </div>
                  <div className="px-3 py-2">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                      Identity
                    </div>
                    <div className="mt-0.5 text-xs font-medium text-zinc-800 dark:text-[#FAFAFA]">
                      {confirmedResult.isAnonymous ? 'Anonymous' : 'Named Report'}
                    </div>
                  </div>
                  <div className="px-3 py-2">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                      Routing
                    </div>
                    <div className="mt-0.5 text-xs font-medium text-zinc-800 dark:text-[#FAFAFA]">
                      {confirmedResult.isSensitive ? 'Restricted Oversight' : 'Standard Queue'}
                    </div>
                  </div>
                </div>

                <div className="flex justify-end">
                  <Button variant="primary" size="md" onClick={resetAndClose}>
                    Done
                  </Button>
                </div>
              </div>
            ) : (
              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5 p-4">
                <div className="space-y-1">
                  <label
                    htmlFor="grievance-title"
                    className="block font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-[#A1A1AA]"
                  >
                    Title
                  </label>
                  <input
                    id="grievance-title"
                    type="text"
                    required
                    minLength={3}
                    maxLength={200}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Concise summary of the issue"
                    className="h-9 w-full rounded-md border border-zinc-200 bg-white px-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="grievance-category"
                      className="block font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-[#A1A1AA]"
                    >
                      Category
                    </label>
                    {isSensitive && (
                      <Badge variant="amber">
                        <Lock className="h-3 w-3" aria-hidden="true" />
                        Auto-flagged Sensitive
                      </Badge>
                    )}
                  </div>
                  <select
                    id="grievance-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as GrievanceCategory)}
                    className="h-9 w-full rounded-md border border-zinc-200 bg-white px-3 text-xs text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                  >
                    {GRIEVANCE_CATEGORIES.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {isSensitive && (
                  <div className="rounded-md border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                    Sensitive category selected. Access is restricted strictly to Principal
                    and Counsellor oversight queues.
                  </div>
                )}

                <div className="space-y-1">
                  <label
                    htmlFor="grievance-description"
                    className="block font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-[#A1A1AA]"
                  >
                    Description
                  </label>
                  <textarea
                    id="grievance-description"
                    rows={4}
                    required
                    minLength={5}
                    maxLength={4000}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Provide dates, locations, or details relevant to resolution"
                    className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600"
                  />
                </div>

                <div className="rounded-lg border border-zinc-200/85 bg-zinc-50/70 px-3.5 py-2.5 dark:border-white/[0.08] dark:bg-[#09090B]">
                  <Switch
                    checked={isAnonymous}
                    onChange={setIsAnonymous}
                    label="Anonymous submission"
                    description={
                      isAnonymous
                        ? 'Your name and account ID stay completely hidden from staff while still allowing private status updates.'
                        : 'Your school account ID is linked privately for follow-up.'
                    }
                  />
                  {isAnonymous && (
                    <div className="mt-2 flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400">
                      <EyeOff className="h-3 w-3" aria-hidden="true" />
                      <span>Submitted without personal identity</span>
                    </div>
                  )}
                </div>

                <AnimatePresence>
                  {errorMessage && (
                    <motion.p
                      role="alert"
                      variants={feedbackVariants}
                      initial="hidden"
                      animate="visible"
                      exit="exit"
                      className="overflow-hidden rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                    >
                      {errorMessage}
                    </motion.p>
                  )}
                </AnimatePresence>

                <div className="flex items-center justify-end gap-2 border-t border-zinc-200 pt-3 dark:border-[#27272A]">
                  <Button variant="secondary" size="sm" onClick={resetAndClose}>
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    isLoading={isSubmitting}
                    loadingText="Submitting"
                    disabled={!title.trim() || !description.trim()}
                  >
                    Submit Grievance
                  </Button>
                </div>
              </form>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
