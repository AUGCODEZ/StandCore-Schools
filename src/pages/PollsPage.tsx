import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BarChart3,
  Check,
  Lock,
  Plus,
  RefreshCw,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspaceIdentity } from '../hooks/useWorkspaceIdentity';
import {
  GUEST_READONLY_NOTICE,
  GUEST_SAMPLE_POLLS,
} from '../lib/guestDemoData';
import {
  feedbackVariants,
  modalBackdropVariants,
  modalContentVariants,
} from '../lib/motion';
import {
  createPoll,
  deletePoll,
  listPolls,
  updatePollStatus,
  votePoll,
  type PollWithOptions,
} from '../services';
import { AnimatedTabs } from '../components/ui/AnimatedTabs';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyModuleState } from '../components/ui/EmptyModuleState';

const POLL_TABS = ['Active', 'Closed'] as const;

export function PollsPage() {
  const { school } = useAuth();
  const {
    activeRole,
    permissions,
    canMutateRealData,
    isPreviewActive,
    isGuestMode,
  } = useWorkspaceIdentity();

  const [activeTab, setActiveTab] = useState<(typeof POLL_TABS)[number]>('Active');
  const [polls, setPolls] = useState<PollWithOptions[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [votingPollId, setVotingPollId] = useState<string | null>(null);

  // Poll Builder Modal
  const [isBuilderOpen, setIsBuilderOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [description, setDescription] = useState('');
  const [options, setOptions] = useState<string[]>(['', '']);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const canCreatePoll =
    permissions.isSuperAdmin ||
    activeRole === 'teacher' ||
    activeRole === 'administrator' ||
    activeRole === 'principal' ||
    activeRole === 'super_admin';

  const loadPolls = useCallback(async () => {
    if (isGuestMode) {
      setErrorMessage(null);
      setPolls(
        activeTab === 'Active'
          ? GUEST_SAMPLE_POLLS.filter((p) => p.status === 'active')
          : GUEST_SAMPLE_POLLS.filter((p) => p.status === 'closed'),
      );
      return;
    }
    if (!canMutateRealData || !school?.id) {
      setPolls([]);
      return;
    }
    setIsLoading(true);
    setErrorMessage(null);
    const res = await listPolls(
      school.id,
      activeTab === 'Active' ? 'active' : 'closed',
    );
    setIsLoading(false);
    if (res.error) {
      setErrorMessage(res.error.message);
      return;
    }
    setPolls(res.data);
  }, [canMutateRealData, isGuestMode, school?.id, activeTab]);

  useEffect(() => {
    void loadPolls();
  }, [loadPolls]);

  const handleVote = async (poll: PollWithOptions, optionId: string) => {
    if (!canMutateRealData || poll.status === 'closed' || votingPollId === poll.id) {
      return;
    }
    setVotingPollId(poll.id);
    setErrorMessage(null);
    const res = await votePoll({
      pollId: poll.id,
      optionId,
      schoolId: poll.school_id,
    });
    setVotingPollId(null);

    if (res.error) {
      setErrorMessage(res.error.message);
      return;
    }
    void loadPolls();
  };

  const handleCreatePoll = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    if (!canMutateRealData || !school?.id) {
      setFormError('Sign in with an active staff profile to create a poll.');
      return;
    }

    setIsSubmitting(true);
    const res = await createPoll({
      schoolId: school.id,
      question,
      description,
      options,
    });
    setIsSubmitting(false);

    if (res.error) {
      setFormError(res.error.message);
      return;
    }
    setQuestion('');
    setDescription('');
    setOptions(['', '']);
    setIsBuilderOpen(false);
    setActiveTab('Active');
    void loadPolls();
  };

  const handleToggleStatus = async (poll: PollWithOptions) => {
    if (!canCreatePoll || !canMutateRealData) return;
    const next = poll.status === 'active' ? 'closed' : 'active';
    const res = await updatePollStatus(poll.id, next);
    if (res.error) {
      setErrorMessage(res.error.message);
      return;
    }
    void loadPolls();
  };

  const handleDeletePoll = async (pollId: string) => {
    if (!canCreatePoll || !canMutateRealData) return;
    const res = await deletePoll(pollId);
    if (res.error) {
      setErrorMessage(res.error.message);
      return;
    }
    setPolls((prev) => prev.filter((p) => p.id !== pollId));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
            Polls &amp; Surveys
          </h2>
          <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
            Student feedback polls and school surveys.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadPolls()}
            isLoading={isLoading}
            disabled={!canMutateRealData}
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            Refresh
          </Button>
          {canCreatePoll && (
            <Button
              onClick={() => {
                setFormError(null);
                setIsBuilderOpen(true);
              }}
              disabled={!canMutateRealData}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Create Poll
            </Button>
          )}
        </div>
      </div>

      <AnimatedTabs
        tabs={POLL_TABS}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="Poll status tabs"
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
            icon={BarChart3}
            title="Authentication required"
            description="Sign in with your school account to view and vote in polls."
            statusLabel="Sign in required"
          />
        </Card>
      ) : polls.length === 0 ? (
        <Card>
          <EmptyModuleState
            icon={BarChart3}
            title={`No ${activeTab.toLowerCase()} polls`}
            description="School polls and survey results will appear here once published."
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {polls.map((poll) => (
            <article
              key={poll.id}
              className="flex min-w-0 flex-col justify-between rounded-xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-zinc-900/80"
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant={poll.status === 'active' ? 'emerald' : 'neutral'}>
                    {poll.status.toUpperCase()}
                  </Badge>
                  <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500">
                    {poll.total_votes} {poll.total_votes === 1 ? 'vote' : 'votes'}
                  </span>
                </div>

                <div className="space-y-1">
                  <h3 className="text-base font-semibold text-zinc-900 break-words [overflow-wrap:anywhere] dark:text-[#FAFAFA]">
                    {poll.question}
                  </h3>
                  {poll.description && (
                    <p className="text-xs text-zinc-500 break-words [overflow-wrap:anywhere] dark:text-zinc-400">
                      {poll.description}
                    </p>
                  )}
                </div>

                <div className="space-y-2 pt-1">
                  {poll.options.map((opt) => {
                    const pct =
                      poll.total_votes > 0
                        ? Math.round((opt.vote_count / poll.total_votes) * 100)
                        : 0;
                    const isSelected = poll.user_option_id === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={
                          !canMutateRealData ||
                          poll.status === 'closed' ||
                          votingPollId === poll.id
                        }
                        onClick={() => void handleVote(poll, opt.id)}
                        className={`relative w-full cursor-pointer overflow-hidden rounded-lg border px-3 py-2 text-left text-xs transition-colors disabled:cursor-default ${
                          isSelected
                            ? 'border-emerald-500 bg-emerald-500/10'
                            : 'border-zinc-200 bg-zinc-50 hover:border-zinc-300 dark:border-white/10 dark:bg-zinc-950 dark:hover:border-white/20'
                        }`}
                      >
                        <div
                          aria-hidden="true"
                          style={{ width: `${pct}%` }}
                          className={`absolute inset-y-0 left-0 transition-all duration-300 ${
                            isSelected ? 'bg-emerald-500/20' : 'bg-zinc-200/50 dark:bg-white/5'
                          }`}
                        />
                        <div className="relative z-10 flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 font-medium text-zinc-900 break-words [overflow-wrap:anywhere] dark:text-[#FAFAFA]">
                            {isSelected && (
                              <Check
                                className="h-3.5 w-3.5 shrink-0 text-emerald-500"
                                aria-hidden="true"
                              />
                            )}
                            <span>{opt.option_text}</span>
                          </span>
                          <span className="shrink-0 font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                            {pct}% ({opt.vote_count})
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-3 text-[11px] dark:border-white/10">
                <span className="text-zinc-500 dark:text-zinc-400">
                  By {poll.author_name}
                </span>

                {canCreatePoll && canMutateRealData && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleToggleStatus(poll)}
                      className="inline-flex cursor-pointer items-center gap-1 font-mono text-[11px] text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-[#FAFAFA]"
                    >
                      {poll.status === 'active' ? (
                        <>
                          <Lock className="h-3 w-3" aria-hidden="true" />
                          <span>Close</span>
                        </>
                      ) : (
                        <>
                          <Unlock className="h-3 w-3" aria-hidden="true" />
                          <span>Reopen</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeletePoll(poll.id)}
                      className="cursor-pointer rounded p-1 text-rose-500 hover:bg-rose-500/10"
                      title="Delete poll"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Poll Builder Modal */}
      <AnimatePresence>
        {isBuilderOpen && (
          <motion.div
            variants={modalBackdropVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-[1px] sm:items-center sm:p-4"
            onClick={() => setIsBuilderOpen(false)}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Create poll"
              variants={modalContentVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              onClick={(e) => e.stopPropagation()}
              className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl rounded-b-none border border-zinc-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-xl sm:max-h-[85dvh] sm:rounded-xl sm:pb-0 dark:border-[#27272A] dark:bg-[#111113]"
            >
              <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-[#27272A]">
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                  Create School Poll
                </h3>
                <button
                  type="button"
                  onClick={() => setIsBuilderOpen(false)}
                  aria-label="Close modal"
                  className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded p-1 text-zinc-400 hover:bg-zinc-100 sm:min-h-0 sm:min-w-0 dark:hover:bg-zinc-800"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <form onSubmit={(e) => void handleCreatePoll(e)} className="space-y-3.5 p-4">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]">
                    Question
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={240}
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Which club timing works best for after-school labs?"
                    className="h-9 w-full rounded-md border border-zinc-200 bg-white px-3 text-xs text-zinc-900 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]">
                    Context (optional)
                  </label>
                  <input
                    type="text"
                    maxLength={300}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Applies to Grades 6-10 clubs"
                    className="h-9 w-full rounded-md border border-zinc-200 bg-white px-3 text-xs text-zinc-900 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]">
                      Options ({options.length}/6)
                    </label>
                    {options.length < 6 && (
                      <button
                        type="button"
                        onClick={() => setOptions((prev) => [...prev, ''])}
                        className="cursor-pointer font-mono text-[11px] text-emerald-600 dark:text-emerald-400"
                      >
                        + Add Option
                      </button>
                    )}
                  </div>

                  {options.map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        required
                        maxLength={120}
                        value={opt}
                        onChange={(e) =>
                          setOptions((prev) =>
                            prev.map((v, i) => (i === idx ? e.target.value : v)),
                          )
                        }
                        placeholder={`Option ${idx + 1}`}
                        className="h-8 flex-1 rounded-md border border-zinc-200 bg-white px-3 text-xs text-zinc-900 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                      />
                      {options.length > 2 && (
                        <button
                          type="button"
                          onClick={() =>
                            setOptions((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="cursor-pointer rounded p-1 text-zinc-400 hover:text-rose-500"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  ))}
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
                    onClick={() => setIsBuilderOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" isLoading={isSubmitting} loadingText="Creating…">
                    Launch Poll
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
