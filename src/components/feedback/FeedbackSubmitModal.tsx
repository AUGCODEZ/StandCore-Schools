import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  EyeOff,
  Globe,
  Image as ImageIcon,
  MessageSquarePlus,
  Star,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useWorkspaceIdentity } from '../../hooks/useWorkspaceIdentity';
import { cn } from '../../lib/cn';
import {
  feedbackVariants,
  modalBackdropVariants,
  modalContentVariants,
} from '../../lib/motion';
import { formatFileSize } from '../../lib/relayFiles';
import {
  FEEDBACK_CATEGORIES,
  getFeedbackCategoryMeta,
  submitAppFeedback,
  validateFeedbackScreenshot,
  type FeedbackRecordBundle,
} from '../../services';
import type { FeedbackCategory } from '../../types/database';
import { Button } from '../ui/Button';

interface FeedbackSubmitModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (created: FeedbackRecordBundle) => void;
}

/**
 * Modal for submitting central platform feedback (Bug Report, Feature Request,
 * UI Improvement, General Feedback) with 1-5 star rating and optional PNG/JPEG/WebP screenshot.
 */
export function FeedbackSubmitModal({
  isOpen,
  onClose,
  onCreated,
}: FeedbackSubmitModalProps) {
  const { user, school } = useAuth();
  const { activeRole, isPreviewActive, canMutateRealData } = useWorkspaceIdentity();

  const [category, setCategory] = useState<FeedbackCategory>('feature_request');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [rating, setRating] = useState<number | null>(null);
  const [screenshotFile, setScreenshotFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (previewUrl && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const clearScreenshot = () => {
    if (previewUrl && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(previewUrl);
    }
    setPreviewUrl(null);
    setScreenshotFile(null);
  };

  const resetAndClose = () => {
    setCategory('feature_request');
    setTitle('');
    setDescription('');
    setRating(null);
    clearScreenshot();
    setErrorMessage(null);
    onClose();
  };

  const handleFileChange = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    setErrorMessage(null);
    const err = validateFeedbackScreenshot(file);
    if (err) {
      setErrorMessage(err);
      return;
    }
    clearScreenshot();
    setScreenshotFile(file);
    if (typeof URL.createObjectURL === 'function') {
      setPreviewUrl(URL.createObjectURL(file));
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setIsSubmitting(true);

    const res = await submitAppFeedback({
      category,
      title,
      description,
      rating,
      screenshotFile,
      userId: user?.id ?? null,
      schoolId: school?.id ?? null,
      schoolCode: school?.school_code ?? null,
      role: activeRole,
      usePreviewMode: !canMutateRealData && isPreviewActive,
    });

    setIsSubmitting(false);

    if (res.error) {
      setErrorMessage(res.error.message);
      return;
    }

    onCreated(res.data);
    resetAndClose();
  };

  const categoryMeta = getFeedbackCategoryMeta(category);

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
          aria-labelledby="feedback-modal-title"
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
                <MessageSquarePlus
                  className="h-4 w-4 text-emerald-500"
                  aria-hidden="true"
                />
                <h3
                  id="feedback-modal-title"
                  className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]"
                >
                  Submit Platform Feedback
                </h3>
              </div>

              <button
                type="button"
                onClick={resetAndClose}
                aria-label="Close feedback modal"
                className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900 sm:min-h-0 sm:min-w-0 dark:hover:bg-zinc-800 dark:hover:text-[#FAFAFA]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5 p-4">
              {/* Category Chips */}
              <div className="space-y-1.5">
                <span className="block font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-[#A1A1AA]">
                  Category
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {FEEDBACK_CATEGORIES.map((opt) => {
                    const selected = category === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setCategory(opt.value)}
                        className={cn(
                          'flex cursor-pointer items-center justify-between rounded-md border px-2.5 py-2 text-left text-xs font-medium transition-colors',
                          selected
                            ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#A1A1AA] dark:hover:bg-[#18181B]',
                        )}
                      >
                        <span>{opt.label}</span>
                        {opt.isPublicBoard ? (
                          <Globe className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
                        ) : (
                          <EyeOff className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                  {categoryMeta.isPublicBoard
                    ? 'Shared on the central roadmap for platform upvoting (name and school hidden).'
                    : 'Private to your account and StandCore Platform Super Admins.'}
                </p>
              </div>

              {/* Title */}
              <div className="space-y-1">
                <label
                  htmlFor="feedback-title"
                  className="block font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-[#A1A1AA]"
                >
                  Title
                </label>
                <input
                  id="feedback-title"
                  type="text"
                  required
                  minLength={3}
                  maxLength={160}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Concise summary of the bug or feature idea"
                  className="h-9 w-full rounded-md border border-zinc-200 bg-white px-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600"
                />
              </div>

              {/* 1-5 Star Experience Rating */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-[#A1A1AA]">
                    Experience Rating (Optional)
                  </span>
                  {rating !== null && (
                    <button
                      type="button"
                      onClick={() => setRating(null)}
                      className="cursor-pointer font-mono text-[10px] text-zinc-400 hover:text-zinc-700 dark:hover:text-[#FAFAFA]"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-1.5" role="group" aria-label="Experience rating">
                  {[1, 2, 3, 4, 5].map((value) => {
                    const active = rating !== null && value <= rating;
                    return (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setRating(value)}
                        aria-label={`Rate ${value} out of 5 stars`}
                        aria-pressed={active}
                        className={cn(
                          'inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border transition-colors',
                          active
                            ? 'border-amber-500/40 bg-amber-500/10 text-amber-500'
                            : 'border-zinc-200 bg-white text-zinc-400 hover:border-zinc-300 hover:text-zinc-600 dark:border-[#27272A] dark:bg-[#09090B] dark:text-zinc-600 dark:hover:text-[#A1A1AA]',
                        )}
                      >
                        <Star
                          className={cn('h-3.5 w-3.5', active && 'fill-current')}
                          aria-hidden="true"
                        />
                      </button>
                    );
                  })}
                  {rating !== null && (
                    <span className="ml-1 font-mono text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                      {rating}/5
                    </span>
                  )}
                </div>
              </div>

              {/* Description */}
              <div className="space-y-1">
                <label
                  htmlFor="feedback-description"
                  className="block font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-[#A1A1AA]"
                >
                  Details
                </label>
                <textarea
                  id="feedback-description"
                  rows={4}
                  required
                  minLength={5}
                  maxLength={4000}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe steps to reproduce, expected behavior, or improvement impact"
                  className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600"
                />
              </div>

              {/* Optional Screenshot Attachment */}
              <div className="space-y-1.5">
                <span className="block font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:text-[#A1A1AA]">
                  Screenshot (Optional · PNG/JPEG/WebP, max 5 MB)
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => {
                    handleFileChange(e.target.files);
                    e.target.value = '';
                  }}
                  className="hidden"
                />

                {screenshotFile ? (
                  <div className="flex items-center justify-between gap-2 rounded-md border border-zinc-200 bg-zinc-50 p-2 dark:border-[#27272A] dark:bg-[#09090B]">
                    <div className="flex min-w-0 items-center gap-2.5">
                      {previewUrl ? (
                        <img
                          src={previewUrl}
                          alt={screenshotFile.name}
                          className="h-9 w-9 shrink-0 rounded-sm border border-zinc-200 object-cover dark:border-[#27272A]"
                        />
                      ) : (
                        <ImageIcon className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
                      )}
                      <div className="min-w-0">
                        <div className="truncate font-mono text-[11px] text-zinc-800 dark:text-[#FAFAFA]">
                          {screenshotFile.name}
                        </div>
                        <div className="font-mono text-[10px] text-zinc-400">
                          {formatFileSize(screenshotFile.size)}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={clearScreenshot}
                      aria-label="Remove screenshot"
                      className="cursor-pointer rounded p-1 text-zinc-400 hover:text-zinc-900 dark:hover:text-[#FAFAFA]"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-zinc-200 bg-zinc-50/60 px-3 py-2.5 text-xs text-zinc-600 transition-colors hover:border-zinc-300 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#A1A1AA] dark:hover:border-zinc-600 dark:hover:text-[#FAFAFA]"
                  >
                    <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Attach screenshot</span>
                  </button>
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
                  Submit Feedback
                </Button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
