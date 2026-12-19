import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Hash, Timer, X } from 'lucide-react';
import {
  feedbackVariants,
  modalBackdropVariants,
  modalContentVariants,
} from '../../lib/motion';
import {
  COMMUNITY_CATEGORY_OPTIONS,
  createChannel,
  SLOW_MODE_PRESETS,
  slugifyChannelName,
  updateChannel,
  validateCommunityChannelInput,
} from '../../services';
import type { CommunityChannel } from '../../types/database';
import { Button } from '../ui/Button';
import { Switch } from '../ui/Switch';

interface CommunityChannelModalProps {
  isOpen: boolean;
  schoolId: string;
  editingChannel: CommunityChannel | null;
  canMutateRealData: boolean;
  onClose: () => void;
  onSaved: (channel: CommunityChannel) => void;
}

const INPUT_CLASS =
  'h-9 w-full rounded-md border border-zinc-200 bg-white px-3 text-xs text-zinc-900 placeholder:text-zinc-400 transition-colors focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-zinc-600';

/**
 * Staff modal for creating or editing a custom/default School Community channel,
 * including category placement, read-only posting restrictions, and slow mode.
 */
export function CommunityChannelModal({
  isOpen,
  schoolId,
  editingChannel,
  canMutateRealData,
  onClose,
  onSaved,
}: CommunityChannelModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<string>('Classes & Clubs');
  const [isReadOnly, setIsReadOnly] = useState(false);
  const [slowModeSeconds, setSlowModeSeconds] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      if (editingChannel) {
        setName(editingChannel.name);
        setDescription(editingChannel.description ?? '');
        setCategory(editingChannel.category);
        setIsReadOnly(editingChannel.is_read_only);
        setSlowModeSeconds(editingChannel.slow_mode_seconds);
      } else {
        setName('');
        setDescription('');
        setCategory('Classes & Clubs');
        setIsReadOnly(false);
        setSlowModeSeconds(0);
      }
      setErrorMessage(null);
    }
  }, [isOpen, editingChannel]);

  const slugPreview = slugifyChannelName(name) || 'channel-name';

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    if (!canMutateRealData || !schoolId) {
      setErrorMessage('Sign in as faculty or leadership to manage channels.');
      return;
    }

    const err = validateCommunityChannelInput({
      name,
      category,
      slowModeSeconds,
    });
    if (err) {
      setErrorMessage(err);
      return;
    }

    setIsSubmitting(true);
    const result = editingChannel
      ? await updateChannel(editingChannel.id, {
          name,
          description,
          category,
          is_read_only: isReadOnly,
          slow_mode_seconds: slowModeSeconds,
        })
      : await createChannel({
          schoolId,
          name,
          description,
          category,
          isReadOnly,
          slowModeSeconds,
        });
    setIsSubmitting(false);

    if (result.error) {
      setErrorMessage(result.error.message);
      return;
    }

    onSaved(result.data);
    onClose();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="community-channel-backdrop"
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
            aria-label={editingChannel ? 'Edit channel' : 'Create community channel'}
            variants={modalContentVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-2xl rounded-b-none border border-zinc-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-xl sm:max-h-[85dvh] sm:rounded-md sm:pb-0 dark:border-[#27272A] dark:bg-[#111113]"
          >
            <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-[#27272A]">
              <div className="flex items-center gap-2">
                <Hash className="h-4 w-4 text-emerald-500" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                  {editingChannel ? `Edit #${editingChannel.slug}` : 'Create Channel'}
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
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="community-channel-name"
                    className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                  >
                    Channel Name
                  </label>
                  <span className="font-mono text-[10px] text-cyan-600 dark:text-cyan-400">
                    #{slugPreview}
                  </span>
                </div>
                <input
                  id="community-channel-name"
                  type="text"
                  required
                  maxLength={48}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="class-6a-ict or coding-club"
                  className={`${INPUT_CLASS} font-mono`}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label
                    htmlFor="community-channel-category"
                    className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                  >
                    Category
                  </label>
                  <select
                    id="community-channel-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className={INPUT_CLASS}
                  >
                    {COMMUNITY_CATEGORY_OPTIONS.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="community-channel-slowmode"
                    className="flex items-center gap-1 text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                  >
                    <Timer className="h-3 w-3 text-cyan-500" aria-hidden="true" />
                    <span>Slow Mode</span>
                  </label>
                  <select
                    id="community-channel-slowmode"
                    value={slowModeSeconds}
                    onChange={(e) => setSlowModeSeconds(Number(e.target.value))}
                    className={INPUT_CLASS}
                  >
                    {SLOW_MODE_PRESETS.map((preset) => (
                      <option key={preset.seconds} value={preset.seconds}>
                        {preset.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="community-channel-desc"
                  className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                >
                  Description
                </label>
                <input
                  id="community-channel-desc"
                  type="text"
                  maxLength={140}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Topic and expectations for this channel"
                  className={INPUT_CLASS}
                />
              </div>

              <div className="rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2.5 dark:border-[#27272A] dark:bg-[#09090B]">
                <Switch
                  checked={isReadOnly}
                  onChange={setIsReadOnly}
                  label="Read-only for students"
                  description="Only staff may create new posts; students can reply and support."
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
                  loadingText={editingChannel ? 'Saving…' : 'Creating…'}
                >
                  {editingChannel ? 'Save Channel' : 'Create Channel'}
                </Button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
