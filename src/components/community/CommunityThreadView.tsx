import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowUp,
  ChevronRight,
  Eye,
  EyeOff,
  Hash,
  Lock,
  MessageSquare,
  Pin,
  PinOff,
  RefreshCw,
  Send,
  Trash2,
  Unlock,
} from 'lucide-react';
import { feedbackVariants } from '../../lib/motion';
import { trackAnalyticsEvent } from '../../lib/analyticsTracker';
import { GUEST_READONLY_NOTICE } from '../../lib/guestDemoData';
import {
  createReply,
  deleteReply,
  deleteThread,
  formatCommunityRoleLabel,
  hideReply,
  listThreadReplies,
  moderateThread,
  toggleThreadSupport,
  validateCommunityReplyBody,
  type CommunityThreadWithSupport,
} from '../../services';
import type { CommunityReply } from '../../types/database';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';

interface CommunityThreadViewProps {
  thread: CommunityThreadWithSupport;
  channelSlug: string;
  currentUserId: string | null;
  canModerate: boolean;
  canMutateRealData: boolean;
  isSuperAdmin?: boolean;
  isGuestMode?: boolean;
  guestReplies?: CommunityReply[];
  realtimeRevision?: number;
  onBack: () => void;
  onThreadUpdated: (updated: CommunityThreadWithSupport) => void;
  onThreadDeleted: (threadId: string) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'SC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatFullTimestamp(isoString: string): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/**
 * Dedicated full-card thread reading screen replacing the narrow third-pane split.
 * Renders wrapped hero post content, structured reply cards, moderation bar, and reply composer.
 */
export function CommunityThreadView({
  thread,
  channelSlug,
  currentUserId,
  canModerate,
  canMutateRealData,
  isSuperAdmin = false,
  isGuestMode = false,
  guestReplies,
  realtimeRevision = 0,
  onBack,
  onThreadUpdated,
  onThreadDeleted,
}: CommunityThreadViewProps) {
  const [replies, setReplies] = useState<CommunityReply[]>(guestReplies ?? []);
  const [isLoadingReplies, setIsLoadingReplies] = useState(false);
  const [replyBody, setReplyBody] = useState('');
  const [isSendingReply, setIsSendingReply] = useState(false);
  const [isTogglingSupport, setIsTogglingSupport] = useState(false);
  const [isModerating, setIsModerating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadReplies = useCallback(async () => {
    if (isGuestMode) {
      setReplies(guestReplies ?? []);
      return;
    }
    if (!canMutateRealData) {
      setReplies([]);
      return;
    }
    setIsLoadingReplies(true);
    const result = await listThreadReplies(thread.id);
    setIsLoadingReplies(false);

    if (result.error) {
      setErrorMessage(result.error.message);
      return;
    }
    setReplies(result.data);
  }, [thread.id, canMutateRealData, isGuestMode, guestReplies]);

  useEffect(() => {
    setErrorMessage(null);
    void loadReplies();
  }, [loadReplies, realtimeRevision]);

  const handleToggleSupport = async () => {
    if (!canMutateRealData || isTogglingSupport) return;
    setIsTogglingSupport(true);
    setErrorMessage(null);
    const result = await toggleThreadSupport(thread.id, thread.school_id);
    setIsTogglingSupport(false);

    if (result.error) {
      setErrorMessage(result.error.message);
      return;
    }

    onThreadUpdated({
      ...thread,
      has_supported: result.data.supported,
      support_count: result.data.supportCount,
    });

    void trackAnalyticsEvent({
      eventType: 'support_toggled',
      routePath: '/community',
      isSuperAdmin,
    });
  };

  const handleModerate = async (updates: {
    is_pinned?: boolean;
    is_locked?: boolean;
    is_hidden?: boolean;
  }) => {
    if (!canModerate || !canMutateRealData || isModerating) return;
    setIsModerating(true);
    setErrorMessage(null);
    const result = await moderateThread(thread.id, updates);
    setIsModerating(false);

    if (result.error) {
      setErrorMessage(result.error.message);
      return;
    }

    onThreadUpdated({
      ...result.data,
      has_supported: thread.has_supported,
    });
  };

  const handleDeleteThread = async () => {
    if (!canMutateRealData || isModerating) return;
    setIsModerating(true);
    setErrorMessage(null);
    const result = await deleteThread(thread.id);
    setIsModerating(false);

    if (result.error) {
      setErrorMessage(result.error.message);
      return;
    }
    onThreadDeleted(thread.id);
  };

  const handlePostReply = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (thread.is_locked || !canMutateRealData) return;
    setErrorMessage(null);

    const validationError = validateCommunityReplyBody(replyBody);
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    setIsSendingReply(true);
    const result = await createReply({
      threadId: thread.id,
      schoolId: thread.school_id,
      body: replyBody,
    });
    setIsSendingReply(false);

    if (result.error) {
      setErrorMessage(result.error.message);
      return;
    }

    setReplyBody('');
    const nextReplies = replies.some((r) => r.id === result.data.id)
      ? replies
      : [...replies, result.data];
    setReplies(nextReplies);
    onThreadUpdated({
      ...thread,
      reply_count: nextReplies.filter((r) => !r.is_hidden).length,
    });

    void trackAnalyticsEvent({
      eventType: 'community_reply_created',
      routePath: '/community',
      isSuperAdmin,
    });
  };

  const handleToggleReplyHidden = async (reply: CommunityReply) => {
    if (!canModerate || !canMutateRealData) return;
    setErrorMessage(null);
    const result = await hideReply(reply.id, !reply.is_hidden);
    if (result.error) {
      setErrorMessage(result.error.message);
      return;
    }
    const nextReplies = replies.map((r) => (r.id === reply.id ? result.data : r));
    setReplies(nextReplies);
    onThreadUpdated({
      ...thread,
      reply_count: nextReplies.filter((r) => !r.is_hidden).length,
    });
  };

  const handleDeleteReply = async (reply: CommunityReply) => {
    if (!canMutateRealData) return;
    setErrorMessage(null);
    const result = await deleteReply(reply.id);
    if (result.error) {
      setErrorMessage(result.error.message);
      return;
    }
    const nextReplies = replies.filter((r) => r.id !== reply.id);
    setReplies(nextReplies);
    onThreadUpdated({
      ...thread,
      reply_count: nextReplies.filter((r) => !r.is_hidden).length,
    });
  };

  const isThreadAuthor = Boolean(currentUserId && thread.author_id === currentUserId);

  return (
    <div className="space-y-5">
      {/* Navigation Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" size="sm" onClick={onBack}>
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to #{channelSlug}</span>
          </Button>

          <nav
            aria-label="Thread breadcrumb"
            className="hidden items-center gap-1.5 text-xs text-zinc-500 sm:flex dark:text-[#A1A1AA]"
          >
            <span className="font-medium text-zinc-700 dark:text-zinc-300">
              School Community
            </span>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="font-mono text-emerald-600 dark:text-emerald-400">
              #{channelSlug}
            </span>
          </nav>
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={() => void loadReplies()}
          isLoading={isLoadingReplies}
          disabled={!canMutateRealData}
        >
          <RefreshCw className="h-3 w-3" aria-hidden="true" />
          <span>Refresh</span>
        </Button>
      </div>

      {/* Centered Max-Width Reading Container */}
      <div className="mx-auto max-w-4xl space-y-5">
        {/* Hero Post Card */}
        <article className="min-w-0 rounded-xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-zinc-900/80">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 font-mono text-[11px] font-medium text-zinc-700 dark:border-white/10 dark:bg-zinc-950 dark:text-zinc-300">
                <Hash className="h-3 w-3 text-emerald-500" aria-hidden="true" />
                <span>{channelSlug}</span>
              </span>
              {thread.is_pinned && <Badge variant="emerald">PINNED</Badge>}
              {thread.is_locked && <Badge variant="amber">LOCKED</Badge>}
              {thread.is_hidden && <Badge variant="rose">HIDDEN</Badge>}
            </div>

            <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
              {formatFullTimestamp(thread.created_at)}
            </span>
          </div>

          <h1 className="mt-4 text-xl font-semibold tracking-tight text-zinc-900 break-words [overflow-wrap:anywhere] dark:text-[#FAFAFA]">
            {thread.title}
          </h1>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-zinc-200 bg-zinc-50 font-mono text-[11px] font-semibold text-zinc-800 dark:border-white/10 dark:bg-zinc-950 dark:text-zinc-200">
              {getInitials(thread.author_name)}
            </span>
            <span className="text-xs font-medium text-zinc-900 dark:text-[#FAFAFA]">
              {thread.author_name}
            </span>
            <Badge
              variant={
                thread.author_role === 'principal' || thread.author_role === 'teacher'
                  ? 'emerald'
                  : 'neutral'
              }
            >
              {formatCommunityRoleLabel(thread.author_role)} &middot;{' '}
              {thread.author_school_user_id}
            </Badge>
          </div>

          <div className="mt-4 text-sm leading-relaxed whitespace-pre-wrap text-zinc-700 break-words [overflow-wrap:anywhere] dark:text-zinc-300">
            {thread.body}
          </div>

          {/* Support + Staff Moderation Footer */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 pt-4 dark:border-white/10">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => void handleToggleSupport()}
                disabled={!canMutateRealData || isTogglingSupport}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                  thread.has_supported
                    ? 'border-emerald-500 bg-emerald-500 text-zinc-950 hover:bg-emerald-400'
                    : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300'
                }`}
              >
                <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Support</span>
                <span className="font-mono">{thread.support_count}</span>
              </button>

              <span className="inline-flex items-center gap-1.5 font-mono text-xs text-zinc-500 dark:text-zinc-400">
                <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {thread.reply_count} {thread.reply_count === 1 ? 'reply' : 'replies'}
                </span>
              </span>
            </div>

            {(canModerate || isThreadAuthor) && (
              <div className="flex flex-wrap items-center gap-1.5">
                {canModerate && (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={isModerating || !canMutateRealData}
                      onClick={() =>
                        void handleModerate({ is_pinned: !thread.is_pinned })
                      }
                    >
                      {thread.is_pinned ? (
                        <>
                          <PinOff className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Unpin</span>
                        </>
                      ) : (
                        <>
                          <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Pin</span>
                        </>
                      )}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={isModerating || !canMutateRealData}
                      onClick={() =>
                        void handleModerate({ is_locked: !thread.is_locked })
                      }
                    >
                      {thread.is_locked ? (
                        <>
                          <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Unlock</span>
                        </>
                      ) : (
                        <>
                          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Lock</span>
                        </>
                      )}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={isModerating || !canMutateRealData}
                      onClick={() =>
                        void handleModerate({ is_hidden: !thread.is_hidden })
                      }
                    >
                      {thread.is_hidden ? (
                        <>
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Restore</span>
                        </>
                      ) : (
                        <>
                          <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Hide</span>
                        </>
                      )}
                    </Button>
                  </>
                )}

                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={isModerating || !canMutateRealData}
                  onClick={() => void handleDeleteThread()}
                  className="text-rose-600 hover:text-rose-700 dark:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Delete</span>
                </Button>
              </div>
            )}
          </div>
        </article>

        {/* Replies Section */}
        <section className="space-y-3">
          <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Replies ({replies.length})
          </h2>

          {isLoadingReplies && replies.length === 0 ? (
            <div className="h-24 animate-pulse rounded-xl border border-zinc-200 bg-zinc-50 dark:border-white/10 dark:bg-zinc-900/60" />
          ) : replies.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-200 bg-white/60 px-4 py-6 text-center text-xs text-zinc-500 dark:border-white/10 dark:bg-zinc-900/40 dark:text-zinc-400">
              No replies yet. Be the first to respond below.
            </div>
          ) : (
            <div className="space-y-3">
              {replies.map((reply) => {
                const isReplyAuthor = Boolean(
                  currentUserId && reply.author_id === currentUserId,
                );
                return (
                  <div
                    key={reply.id}
                    className={`min-w-0 rounded-xl border p-4 shadow-sm ${
                      reply.is_hidden
                        ? 'border-rose-200 bg-rose-50/40 dark:border-rose-500/30 dark:bg-rose-500/5'
                        : 'border-zinc-200 bg-white dark:border-white/10 dark:bg-zinc-900/80'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-zinc-200 bg-zinc-50 font-mono text-[10px] font-semibold text-zinc-700 dark:border-white/10 dark:bg-zinc-950 dark:text-zinc-300">
                          {getInitials(reply.author_name)}
                        </span>
                        <span className="text-xs font-medium text-zinc-900 dark:text-[#FAFAFA]">
                          {reply.author_name}
                        </span>
                        <Badge variant="neutral">
                          {formatCommunityRoleLabel(reply.author_role)} &middot;{' '}
                          {reply.author_school_user_id}
                        </Badge>
                        {reply.is_hidden && <Badge variant="rose">HIDDEN</Badge>}
                      </div>

                      <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500">
                        {formatFullTimestamp(reply.created_at)}
                      </span>
                    </div>

                    <p className="mt-2.5 text-sm leading-relaxed whitespace-pre-wrap text-zinc-700 break-words [overflow-wrap:anywhere] dark:text-zinc-300">
                      {reply.body}
                    </p>

                    {!isGuestMode && (canModerate || isReplyAuthor) && (
                      <div className="mt-3 flex items-center justify-end gap-3 border-t border-zinc-100 pt-2 dark:border-white/10">
                        {canModerate && (
                          <button
                            type="button"
                            onClick={() => void handleToggleReplyHidden(reply)}
                            className="cursor-pointer font-mono text-[11px] text-zinc-500 transition-colors hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-[#FAFAFA]"
                          >
                            {reply.is_hidden ? 'Restore reply' : 'Hide reply'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleDeleteReply(reply)}
                          className="cursor-pointer font-mono text-[11px] text-rose-600 transition-colors hover:text-rose-700 dark:text-rose-400"
                        >
                          Delete
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Clean Reply Composer Card */}
        <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-zinc-900/80">
          <AnimatePresence>
            {errorMessage && (
              <motion.p
                role="alert"
                variants={feedbackVariants}
                initial="hidden"
                animate="visible"
                exit="exit"
                className="mb-3 overflow-hidden rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
              >
                {errorMessage}
              </motion.p>
            )}
          </AnimatePresence>

          {thread.is_locked ? (
            <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-300">
              <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Thread locked by staff. New replies are disabled.</span>
            </div>
          ) : (
            <form onSubmit={(e) => void handlePostReply(e)} className="space-y-3">
              <textarea
                rows={3}
                maxLength={3000}
                value={replyBody}
                onChange={(e) => setReplyBody(e.target.value)}
                disabled={!canMutateRealData}
                placeholder={
                  canMutateRealData
                    ? 'Type a reply…'
                    : 'Sign in with an active school profile to reply.'
                }
                className="w-full resize-y rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 transition-colors focus:border-emerald-500/50 focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/10 dark:bg-zinc-950 dark:text-[#FAFAFA] dark:placeholder:text-zinc-500 dark:focus:bg-zinc-950"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                {isGuestMode ? (
                  <p className="text-xs text-emerald-700 dark:text-emerald-300">
                    {GUEST_READONLY_NOTICE}
                  </p>
                ) : !canMutateRealData ? (
                  <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
                    Sign in with a verified school account to post replies.
                  </p>
                ) : (
                  <span />
                )}
                <Button
                  type="submit"
                  disabled={!canMutateRealData || isGuestMode || !replyBody.trim()}
                  isLoading={isSendingReply}
                  loadingText="Posting…"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Post Reply</span>
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
