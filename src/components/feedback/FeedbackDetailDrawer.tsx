import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  ChevronUp,
  Clock,
  EyeOff,
  Globe,
  Lock,
  Send,
  ShieldCheck,
  Star,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useWorkspaceIdentity } from '../../hooks/useWorkspaceIdentity';
import { cn } from '../../lib/cn';
import {
  feedbackVariants,
  modalBackdropVariants,
  rightDrawerVariants,
} from '../../lib/motion';
import {
  FEEDBACK_PRIORITY_OPTIONS,
  FEEDBACK_STATUS_OPTIONS,
  getFeedbackAttachmentSignedUrl,
  getFeedbackCategoryMeta,
  getFeedbackPriorityMeta,
  getFeedbackStatusMeta,
  postOfficialFeedbackReply,
  updateFeedbackTriage,
  type FeedbackRecordBundle,
  type FeedbackReplyPublic,
} from '../../services';
import type { FeedbackPriority, FeedbackStatus } from '../../types/database';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';

interface FeedbackDetailDrawerProps {
  bundle: FeedbackRecordBundle | null;
  onClose: () => void;
  onToggleVote: (itemId: string, currentlyVoted: boolean) => void;
  onTriageUpdated: (
    itemId: string,
    patch: { status: FeedbackStatus; priority: FeedbackPriority; updated_at: string },
  ) => void;
  onReplyPosted: (itemId: string, reply: FeedbackReplyPublic) => void;
}

function formatDate(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Detail drawer for reading feedback, signed private screenshot attachments,
 * official StandCore Team replies, and (for Platform Super Admins only)
 * managing status, priority, and posting official responses.
 */
export function FeedbackDetailDrawer({
  bundle,
  onClose,
  onToggleVote,
  onTriageUpdated,
  onReplyPosted,
}: FeedbackDetailDrawerProps) {
  const { user } = useAuth();
  const { permissions, isPreviewActive, canMutateRealData } =
    useWorkspaceIdentity();

  const isPlatformSuperAdmin = permissions.isSuperAdmin;
  const usePreviewMode = !canMutateRealData && isPreviewActive;

  const [statusValue, setStatusValue] = useState<FeedbackStatus>(
    bundle?.item.status ?? 'open',
  );
  const [priorityValue, setPriorityValue] = useState<FeedbackPriority>(
    bundle?.item.priority ?? 'medium',
  );
  const [triageSaving, setTriageSaving] = useState(false);
  const [triageError, setTriageError] = useState<string | null>(null);
  const [triageSaved, setTriageSaved] = useState(false);

  const [replyText, setReplyText] = useState('');
  const [replySaving, setReplySaving] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);

  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!bundle) return;
    setStatusValue(bundle.item.status);
    setPriorityValue(bundle.item.priority);
    setTriageError(null);
    setTriageSaved(false);
    setReplyText('');
    setReplyError(null);
    setSignedUrls({});

    if (bundle.attachments.length === 0) return;

    let cancelled = false;
    void Promise.all(
      bundle.attachments.map(async (att) => {
        const res = await getFeedbackAttachmentSignedUrl({
          attachment: att,
          usePreviewMode,
        });
        return { id: att.id, url: res.error ? null : res.data };
      }),
    ).then((entries) => {
      if (cancelled) return;
      const next: Record<string, string> = {};
      for (const entry of entries) {
        if (entry.url) next[entry.id] = entry.url;
      }
      setSignedUrls(next);
    });

    return () => {
      cancelled = true;
    };
  }, [bundle?.item.id, bundle?.attachments.length, usePreviewMode]);

  const handleSaveTriage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!bundle) return;
    setTriageError(null);
    setTriageSaved(false);
    setTriageSaving(true);

    const res = await updateFeedbackTriage({
      feedbackId: bundle.item.id,
      status: statusValue,
      priority: priorityValue,
      isSuperAdmin: isPlatformSuperAdmin,
      usePreviewMode,
    });

    setTriageSaving(false);

    if (res.error) {
      setTriageError(res.error.message);
      return;
    }

    setTriageSaved(true);
    onTriageUpdated(bundle.item.id, res.data);
    globalThis.setTimeout(() => setTriageSaved(false), 1800);
  };

  const handlePostReply = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!bundle) return;
    setReplyError(null);
    setReplySaving(true);

    const res = await postOfficialFeedbackReply({
      feedbackId: bundle.item.id,
      body: replyText,
      responderId: user?.id ?? null,
      isSuperAdmin: isPlatformSuperAdmin,
      usePreviewMode,
    });

    setReplySaving(false);

    if (res.error) {
      setReplyError(res.error.message);
      return;
    }

    setReplyText('');
    onReplyPosted(bundle.item.id, res.data);
  };

  return (
    <AnimatePresence>
      {bundle && (
        <motion.div
          variants={modalBackdropVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label={bundle.item.title}
        >
          <div className="flex-1" onClick={onClose} aria-hidden="true" />
          <motion.aside
            variants={rightDrawerVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="flex h-dvh w-full max-w-none flex-col border-l border-zinc-200 bg-white pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] shadow-2xl sm:max-w-lg sm:pt-0 sm:pb-0 dark:border-[#27272A] dark:bg-[#111113]"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-[#27272A]">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-zinc-900 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]">
                  {bundle.item.tracking_code}
                </span>
                <Badge variant={getFeedbackStatusMeta(bundle.item.status).badgeVariant}>
                  {getFeedbackStatusMeta(bundle.item.status).label}
                </Badge>
                <Badge variant={getFeedbackPriorityMeta(bundle.item.priority).badgeVariant}>
                  Priority: {getFeedbackPriorityMeta(bundle.item.priority).label}
                </Badge>
                <Badge variant="neutral">
                  {getFeedbackCategoryMeta(bundle.item.category).isPublicBoard ? (
                    <>
                      <Globe className="h-3 w-3" aria-hidden="true" />
                      <span>Platform Board</span>
                    </>
                  ) : (
                    <>
                      <EyeOff className="h-3 w-3" aria-hidden="true" />
                      <span>Private</span>
                    </>
                  )}
                </Badge>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close feedback drawer"
                className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900 sm:min-h-0 sm:min-w-0 dark:hover:bg-[#18181B] dark:hover:text-[#FAFAFA]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 space-y-4 overflow-y-auto p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                    <Badge variant="neutral">
                      {getFeedbackCategoryMeta(bundle.item.category).label}
                    </Badge>
                    <span>&middot;</span>
                    <span>{bundle.item.submitter_role}</span>
                    {bundle.item.school_code && (
                      <>
                        <span>&middot;</span>
                        <span>{bundle.item.school_code}</span>
                      </>
                    )}
                  </div>
                  <h3 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
                    {bundle.item.title}
                  </h3>
                  <div className="flex flex-wrap items-center gap-3 font-mono text-[10px] text-zinc-400 dark:text-zinc-500">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {formatDate(bundle.item.created_at)}
                    </span>
                    {bundle.item.rating !== null && (
                      <span className="inline-flex items-center gap-1 text-amber-500">
                        <Star className="h-3 w-3 fill-current" aria-hidden="true" />
                        <span>{bundle.item.rating}/5 rating</span>
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onToggleVote(bundle.item.id, bundle.item.has_voted)
                  }
                  aria-pressed={bundle.item.has_voted}
                  className={cn(
                    'flex shrink-0 cursor-pointer flex-col items-center rounded-md border px-2.5 py-1.5 font-mono text-xs transition-colors',
                    bundle.item.has_voted
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#A1A1AA] dark:hover:bg-[#18181B]',
                  )}
                >
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{bundle.item.upvote_count}</span>
                </button>
              </div>

              <div className="rounded-md border border-zinc-200 bg-zinc-50/70 p-3 dark:border-[#27272A] dark:bg-[#09090B]">
                <div className="mb-1 font-mono text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                  Description
                </div>
                <p className="whitespace-pre-wrap text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                  {bundle.item.description}
                </p>
              </div>

              {/* Screenshot Attachments (Signed URLs) */}
              {bundle.attachments.length > 0 && (
                <div className="space-y-2">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                    Screenshot Attachment ({bundle.attachments.length})
                  </div>
                  <div className="space-y-2">
                    {bundle.attachments.map((att) => {
                      const url = signedUrls[att.id] ?? att.localPreviewUrl;
                      return (
                        <div
                          key={att.id}
                          className="overflow-hidden rounded-md border border-zinc-200 bg-zinc-50 dark:border-[#27272A] dark:bg-[#09090B]"
                        >
                          {url ? (
                            <a
                              href={url}
                              target="_blank"
                              rel="noreferrer"
                              className="block"
                            >
                              <img
                                src={url}
                                alt={att.file_name}
                                className="max-h-64 w-full object-contain bg-zinc-100 dark:bg-zinc-950"
                              />
                            </a>
                          ) : (
                            <div className="px-3 py-4 text-center font-mono text-[11px] text-zinc-400">
                              Loading signed screenshot URL...
                            </div>
                          )}
                          <div className="flex items-center justify-between border-t border-zinc-200 px-3 py-1.5 font-mono text-[10px] text-zinc-500 dark:border-[#27272A] dark:text-[#A1A1AA]">
                            <span className="truncate">{att.file_name}</span>
                            <span>{att.mime_type}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Platform Super Admin Triage Controls */}
              {isPlatformSuperAdmin && (
                <form
                  onSubmit={(e) => void handleSaveTriage(e)}
                  className="space-y-3 rounded-md border border-emerald-200/70 bg-emerald-50/30 p-3 dark:border-emerald-500/25 dark:bg-emerald-500/5"
                >
                  <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Platform Super Admin Triage</span>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label
                        htmlFor="feedback-status-select"
                        className="block font-mono text-[10px] uppercase tracking-wider text-zinc-500 dark:text-[#A1A1AA]"
                      >
                        Status
                      </label>
                      <select
                        id="feedback-status-select"
                        value={statusValue}
                        onChange={(e) => setStatusValue(e.target.value as FeedbackStatus)}
                        className="h-8 w-full rounded-md border border-zinc-200 bg-white px-2 text-xs text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                      >
                        {FEEDBACK_STATUS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="feedback-priority-select"
                        className="block font-mono text-[10px] uppercase tracking-wider text-zinc-500 dark:text-[#A1A1AA]"
                      >
                        Priority
                      </label>
                      <select
                        id="feedback-priority-select"
                        value={priorityValue}
                        onChange={(e) =>
                          setPriorityValue(e.target.value as FeedbackPriority)
                        }
                        className="h-8 w-full rounded-md border border-zinc-200 bg-white px-2 text-xs text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                      >
                        {FEEDBACK_PRIORITY_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <AnimatePresence>
                    {triageError && (
                      <motion.p
                        role="alert"
                        variants={feedbackVariants}
                        initial="hidden"
                        animate="visible"
                        exit="exit"
                        className="overflow-hidden text-xs text-rose-600 dark:text-rose-400"
                      >
                        {triageError}
                      </motion.p>
                    )}
                    {triageSaved && (
                      <motion.p
                        variants={feedbackVariants}
                        initial="hidden"
                        animate="visible"
                        exit="exit"
                        className="flex items-center gap-1.5 overflow-hidden text-xs text-emerald-600 dark:text-emerald-400"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Status &amp; priority updated.
                      </motion.p>
                    )}
                  </AnimatePresence>

                  <div className="flex justify-end">
                    <Button
                      type="submit"
                      variant="secondary"
                      size="sm"
                      isLoading={triageSaving}
                      loadingText="Saving"
                      disabled={
                        statusValue === bundle.item.status &&
                        priorityValue === bundle.item.priority
                      }
                    >
                      Save Status &amp; Priority
                    </Button>
                  </div>
                </form>
              )}

              {/* Official StandCore Team Replies */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                    Official Replies ({bundle.replies.length})
                  </span>
                  {!isPlatformSuperAdmin && (
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] text-zinc-400 dark:text-zinc-500">
                      <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                      StandCore Team only
                    </span>
                  )}
                </div>

                {bundle.replies.length === 0 ? (
                  <p className="rounded-md border border-dashed border-zinc-200 px-3 py-3 text-xs text-zinc-500 dark:border-[#27272A] dark:text-[#A1A1AA]">
                    No official StandCore Team replies yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {bundle.replies.map((reply) => (
                      <div
                        key={reply.id}
                        className="space-y-1.5 rounded-md border border-emerald-200 bg-emerald-50/40 p-3 dark:border-emerald-500/25 dark:bg-emerald-500/5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="emerald">
                            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                            StandCore Team
                          </Badge>
                          <span className="font-mono text-[10px] text-zinc-400 dark:text-zinc-500">
                            {formatDate(reply.created_at)}
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap text-xs leading-relaxed text-zinc-800 dark:text-[#FAFAFA]">
                          {reply.body}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {isPlatformSuperAdmin && (
                  <form
                    onSubmit={(e) => void handlePostReply(e)}
                    className="space-y-2 border-t border-zinc-200 pt-3 dark:border-[#27272A]"
                  >
                    <label
                      htmlFor="official-feedback-reply"
                      className="block font-mono text-[10px] uppercase tracking-wider text-zinc-500 dark:text-[#A1A1AA]"
                    >
                      Post Official StandCore Team Reply
                    </label>
                    <textarea
                      id="official-feedback-reply"
                      rows={3}
                      required
                      minLength={2}
                      maxLength={3000}
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="Write an official product update or resolution note..."
                      className="w-full rounded-md border border-zinc-200 bg-white px-2.5 py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600"
                    />
                    {replyError && (
                      <p className="text-xs text-rose-600 dark:text-rose-400">
                        {replyError}
                      </p>
                    )}
                    <div className="flex justify-end">
                      <Button
                        type="submit"
                        variant="primary"
                        size="sm"
                        isLoading={replySaving}
                        loadingText="Posting"
                        disabled={!replyText.trim()}
                      >
                        <Send className="h-3 w-3" aria-hidden="true" />
                        Post Official Reply
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
