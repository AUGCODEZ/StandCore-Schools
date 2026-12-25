import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CheckCircle2,
  Megaphone,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspaceIdentity } from '../hooks/useWorkspaceIdentity';
import {
  GUEST_READONLY_NOTICE,
  GUEST_SAMPLE_ANNOUNCEMENTS,
} from '../lib/guestDemoData';
import {
  feedbackVariants,
  modalBackdropVariants,
  modalContentVariants,
} from '../lib/motion';
import {
  createAnnouncement,
  deleteAnnouncement,
  formatCommunityRoleLabel,
  listAnnouncements,
  markAnnouncementRead,
  toggleAnnouncementPin,
  type AnnouncementWithRead,
} from '../services';
import type { AnnouncementCategory } from '../types/database';
import { AnimatedTabs } from '../components/ui/AnimatedTabs';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyModuleState } from '../components/ui/EmptyModuleState';
import { Switch } from '../components/ui/Switch';

const CATEGORIES = ['All', 'Academic', 'Operations', 'Student Life'] as const;
const PUBLISH_CATEGORIES: AnnouncementCategory[] = [
  'Academic',
  'Operations',
  'Student Life',
];

function formatDateTime(isoString: string): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function AnnouncementsPage() {
  const { school } = useAuth();
  const {
    activeRole,
    permissions,
    canMutateRealData,
    isPreviewActive,
    isGuestMode,
  } = useWorkspaceIdentity();

  const [selectedCategory, setSelectedCategory] =
    useState<(typeof CATEGORIES)[number]>('All');
  const [notices, setNotices] = useState<AnnouncementWithRead[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Composer Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [postCategory, setPostCategory] =
    useState<AnnouncementCategory>('Academic');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const canPublish =
    permissions.isSuperAdmin ||
    activeRole === 'teacher' ||
    activeRole === 'administrator' ||
    activeRole === 'principal' ||
    activeRole === 'super_admin';

  const loadNotices = useCallback(async () => {
    if (isGuestMode) {
      setErrorMessage(null);
      setNotices(
        selectedCategory === 'All'
          ? GUEST_SAMPLE_ANNOUNCEMENTS
          : GUEST_SAMPLE_ANNOUNCEMENTS.filter(
              (n) => n.category === selectedCategory,
            ),
      );
      return;
    }
    if (!canMutateRealData || !school?.id) {
      setNotices([]);
      return;
    }
    setIsLoading(true);
    setErrorMessage(null);
    const res = await listAnnouncements(school.id, selectedCategory);
    setIsLoading(false);
    if (res.error) {
      setErrorMessage(res.error.message);
      return;
    }
    setNotices(res.data);
  }, [canMutateRealData, isGuestMode, school?.id, selectedCategory]);

  useEffect(() => {
    void loadNotices();
  }, [loadNotices]);

  const handlePublish = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    if (!canMutateRealData || !school?.id) {
      setFormError('Sign in with an active staff profile to publish notices.');
      return;
    }
    setIsSubmitting(true);
    const res = await createAnnouncement({
      schoolId: school.id,
      category: postCategory,
      title,
      body,
      isPinned,
    });
    setIsSubmitting(false);
    if (res.error) {
      setFormError(res.error.message);
      return;
    }
    setTitle('');
    setBody('');
    setIsPinned(false);
    setIsModalOpen(false);
    void loadNotices();
  };

  const handleAcknowledge = async (notice: AnnouncementWithRead) => {
    if (!canMutateRealData || !school?.id || notice.has_read) return;
    const res = await markAnnouncementRead(notice.id, school.id);
    if (res.error) {
      setErrorMessage(res.error.message);
      return;
    }
    setNotices((prev) =>
      prev.map((item) =>
        item.id === notice.id
          ? { ...item, has_read: true, read_count: res.data.readCount }
          : item,
      ),
    );
  };

  const handleTogglePin = async (notice: AnnouncementWithRead) => {
    if (!canPublish || !canMutateRealData) return;
    const res = await toggleAnnouncementPin(notice.id, !notice.is_pinned);
    if (res.error) {
      setErrorMessage(res.error.message);
      return;
    }
    void loadNotices();
  };

  const handleDelete = async (noticeId: string) => {
    if (!canPublish || !canMutateRealData) return;
    const res = await deleteAnnouncement(noticeId);
    if (res.error) {
      setErrorMessage(res.error.message);
      return;
    }
    setNotices((prev) => prev.filter((item) => item.id !== noticeId));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
            Announcements
          </h2>
          <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
            School notices, exam bulletins, and operational updates.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadNotices()}
            isLoading={isLoading}
            disabled={!canMutateRealData}
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            Refresh
          </Button>
          {canPublish && (
            <Button
              onClick={() => {
                setFormError(null);
                setIsModalOpen(true);
              }}
              disabled={!canMutateRealData}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Post Notice
            </Button>
          )}
        </div>
      </div>

      <AnimatedTabs
        tabs={CATEGORIES}
        activeTab={selectedCategory}
        onChange={setSelectedCategory}
        ariaLabel="Announcement categories"
      />

      {errorMessage && (
        <p
          role="alert"
          className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
        >
          {errorMessage}
        </p>
      )}

      {isGuestMode && (
        <p className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
          {GUEST_READONLY_NOTICE}
        </p>
      )}

      {isPreviewActive ? (
        <Card>
          <EmptyModuleState
            icon={Megaphone}
            title="Authentication required"
            description="Sign in with your school account to read and publish official bulletins."
            statusLabel="Sign in required"
          />
        </Card>
      ) : notices.length === 0 ? (
        <Card>
          <EmptyModuleState
            icon={Megaphone}
            title={`No ${selectedCategory === 'All' ? '' : `${selectedCategory.toLowerCase()} `}notices`}
            description="Official bulletins published for your campus will appear here."
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {notices.map((notice) => (
            <article
              key={notice.id}
              className="flex min-w-0 flex-col justify-between rounded-xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-zinc-900/80"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="neutral">{notice.category}</Badge>
                    {notice.is_pinned && <Badge variant="emerald">PINNED</Badge>}
                  </div>
                  <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500">
                    {formatDateTime(notice.created_at)}
                  </span>
                </div>

                <h3 className="mt-3 text-base font-semibold text-zinc-900 break-words [overflow-wrap:anywhere] dark:text-[#FAFAFA]">
                  {notice.title}
                </h3>
                <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-zinc-600 break-words [overflow-wrap:anywhere] dark:text-zinc-400">
                  {notice.body}
                </p>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-3 dark:border-white/10">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="font-medium text-zinc-800 dark:text-[#FAFAFA]">
                    {notice.author_name}
                  </span>
                  <Badge variant="neutral">
                    {formatCommunityRoleLabel(notice.author_role)} &middot;{' '}
                    {notice.author_school_user_id}
                  </Badge>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!canMutateRealData || notice.has_read}
                    onClick={() => void handleAcknowledge(notice)}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 font-mono text-[11px] transition-colors disabled:cursor-default ${
                      notice.has_read
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 dark:border-white/10 dark:bg-zinc-950 dark:text-zinc-300'
                    }`}
                  >
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    <span>{notice.has_read ? 'Read' : 'Mark Read'}</span>
                    <span>({notice.read_count})</span>
                  </button>

                  {canPublish && canMutateRealData && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleTogglePin(notice)}
                        title={notice.is_pinned ? 'Unpin notice' : 'Pin notice'}
                        className="cursor-pointer rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-white/10 dark:hover:text-[#FAFAFA]"
                      >
                        {notice.is_pinned ? (
                          <PinOff className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(notice.id)}
                        title="Delete notice"
                        className="cursor-pointer rounded p-1 text-rose-500 hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Post Notice Modal */}
      <AnimatePresence>
        {isModalOpen && (
          <motion.div
            variants={modalBackdropVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-[1px] sm:items-center sm:p-4"
            onClick={() => setIsModalOpen(false)}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Post announcement"
              variants={modalContentVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              onClick={(e) => e.stopPropagation()}
              className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl rounded-b-none border border-zinc-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-xl sm:max-h-[85dvh] sm:rounded-xl sm:pb-0 dark:border-[#27272A] dark:bg-[#111113]"
            >
              <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-[#27272A]">
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                  Post Official Notice
                </h3>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  aria-label="Close modal"
                  className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded p-1 text-zinc-400 hover:bg-zinc-100 sm:min-h-0 sm:min-w-0 dark:hover:bg-zinc-800"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <form onSubmit={(e) => void handlePublish(e)} className="space-y-3.5 p-4">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]">
                    Category
                  </label>
                  <select
                    value={postCategory}
                    onChange={(e) =>
                      setPostCategory(e.target.value as AnnouncementCategory)
                    }
                    className="h-9 w-full rounded-md border border-zinc-200 bg-white px-3 text-xs text-zinc-900 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                  >
                    {PUBLISH_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]">
                    Headline
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={160}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Term examination schedule update"
                    className="h-9 w-full rounded-md border border-zinc-200 bg-white px-3 text-xs text-zinc-900 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]">
                    Notice Details
                  </label>
                  <textarea
                    required
                    rows={5}
                    maxLength={4000}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    placeholder="Provide clear schedule details, instructions, or contacts..."
                    className="w-full resize-y rounded-md border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                  />
                </div>

                <div className="rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 dark:border-[#27272A] dark:bg-[#09090B]">
                  <Switch
                    checked={isPinned}
                    onChange={setIsPinned}
                    label="Pin to top of school notices"
                  />
                </div>

                <AnimatePresence>
                  {formError && (
                    <motion.p
                      role="alert"
                      variants={feedbackVariants}
                      initial="hidden"
                      animate="visible"
                      exit="exit"
                      className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                    >
                      {formError}
                    </motion.p>
                  )}
                </AnimatePresence>

                <div className="flex justify-end gap-2 border-t border-zinc-200 pt-3 dark:border-[#27272A]">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setIsModalOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" isLoading={isSubmitting} loadingText="Publishing…">
                    Publish Notice
                  </Button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
