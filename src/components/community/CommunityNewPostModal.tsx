import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Hash, Lock, MessageSquarePlus, X } from 'lucide-react';
import {
  feedbackVariants,
  modalBackdropVariants,
  modalContentVariants,
} from '../../lib/motion';
import {
  createThread,
  validateCommunityThreadInput,
  type CommunityThreadWithSupport,
} from '../../services';
import type { CommunityChannel } from '../../types/database';
import { Button } from '../ui/Button';

interface CommunityNewPostModalProps {
  isOpen: boolean;
  channels: CommunityChannel[];
  defaultChannelId: string;
  schoolId: string;
  canModerate: boolean;
  canMutateRealData: boolean;
  onClose: () => void;
  onCreated: (thread: CommunityThreadWithSupport) => void;
}

const INPUT_CLASS =
  'w-full rounded-md border border-zinc-200 bg-white px-3 text-xs text-zinc-900 placeholder:text-zinc-400 transition-colors focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-zinc-600';

/**
 * Dark-mode compatible modal for publishing a new thread inside an authorized channel.
 */
export function CommunityNewPostModal({
  isOpen,
  channels,
  defaultChannelId,
  schoolId,
  canModerate,
  canMutateRealData,
  onClose,
  onCreated,
}: CommunityNewPostModalProps) {
  const [channelId, setChannelId] = useState<string>(defaultChannelId);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      const preferred = channels.find((c) => c.id === defaultChannelId);
      const fallback =
        preferred && (canModerate || !preferred.is_read_only)
          ? preferred.id
          : (channels.find((c) => canModerate || !c.is_read_only)?.id ?? defaultChannelId);
      setChannelId(fallback);
      setTitle('');
      setBody('');
      setErrorMessage(null);
    }
  }, [isOpen, defaultChannelId, channels, canModerate]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    if (!canMutateRealData || !schoolId) {
      setErrorMessage('Sign in with an active school account to publish a post.');
      return;
    }

    const validationError = validateCommunityThreadInput({
      channelId,
      title,
      body,
    });
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    setIsSubmitting(true);
    const result = await createThread({
      schoolId,
      channelId,
      title,
      body,
    });
    setIsSubmitting(false);

    if (result.error) {
      setErrorMessage(result.error.message);
      return;
    }

    onCreated(result.data);
    onClose();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="community-new-post-backdrop"
          variants={modalBackdropVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-[1px] sm:items-center sm:p-4"
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="New School Community post"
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
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                  New Community Post
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 sm:min-h-0 sm:min-w-0 dark:hover:bg-zinc-800 dark:hover:text-[#FAFAFA]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5 p-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="community-post-channel"
                  className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                >
                  Channel
                </label>
                <div className="relative">
                  <Hash
                    className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-emerald-500"
                    aria-hidden="true"
                  />
                  <select
                    id="community-post-channel"
                    value={channelId}
                    onChange={(e) => setChannelId(e.target.value)}
                    className={`${INPUT_CLASS} h-9 pl-8 font-mono`}
                  >
                    {channels.map((ch) => {
                      const lockedForUser = !canModerate && ch.is_read_only;
                      return (
                        <option
                          key={ch.id}
                          value={ch.id}
                          disabled={lockedForUser}
                        >
                          {ch.slug} ({ch.category})
                          {ch.is_read_only ? ' — Staff only' : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
                {channels.some((c) => c.id === channelId && c.slow_mode_seconds > 0) && (
                  <p className="inline-flex items-center gap-1 font-mono text-[10px] text-cyan-600 dark:text-cyan-400">
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    Slow mode enabled on this channel.
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="community-post-title"
                  className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                >
                  Title
                </label>
                <input
                  id="community-post-title"
                  type="text"
                  required
                  maxLength={160}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Concise topic headline"
                  className={`${INPUT_CLASS} h-9`}
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="community-post-body"
                  className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                >
                  Message
                </label>
                <textarea
                  id="community-post-body"
                  required
                  rows={5}
                  maxLength={4000}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Share context, questions, or ideas with your campus..."
                  className={`${INPUT_CLASS} resize-y py-2 leading-relaxed`}
                />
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
                <Button type="button" variant="secondary" onClick={onClose}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  isLoading={isSubmitting}
                  loadingText="Publishing…"
                >
                  Publish Post
                </Button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
