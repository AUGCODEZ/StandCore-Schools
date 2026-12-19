import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CalendarClock,
  CheckCircle2,
  Plus,
  RefreshCw,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspaceIdentity } from '../hooks/useWorkspaceIdentity';
import {
  GUEST_READONLY_NOTICE,
  GUEST_SAMPLE_SUPPORT_SESSIONS,
} from '../lib/guestDemoData';
import { modalBackdropVariants, modalContentVariants } from '../lib/motion';
import {
  createSupportSession,
  deleteSupportSession,
  listSupportSessions,
  updateSupportSessionStatus,
} from '../services';
import type { SupportSession, SupportSessionStatus } from '../types/database';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyModuleState } from '../components/ui/EmptyModuleState';

const STATUS_META: Record<
  SupportSessionStatus,
  { label: string; variant: 'amber' | 'emerald' | 'rose' }
> = {
  scheduled: { label: 'Scheduled', variant: 'amber' },
  completed: { label: 'Completed', variant: 'emerald' },
  cancelled: { label: 'Cancelled', variant: 'rose' },
};

function formatDateTime(isoString: string): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function SupportSessionsPage() {
  const { school } = useAuth();
  const {
    activeRole,
    permissions,
    canMutateRealData,
    isPreviewActive,
    isGuestMode,
  } = useWorkspaceIdentity();

  const [sessions, setSessions] = useState<SupportSession[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [studentLabel, setStudentLabel] = useState('');
  const [topic, setTopic] = useState('');
  const [scheduledFor, setScheduledFor] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const canManageSessions =
    permissions.isSuperAdmin ||
    activeRole === 'counsellor' ||
    activeRole === 'principal';

  const loadSessions = useCallback(async () => {
    if (isGuestMode) {
      setErrorMessage(null);
      setSessions(GUEST_SAMPLE_SUPPORT_SESSIONS);
      return;
    }

    if (!canMutateRealData || !school?.id) {
      setSessions([]);
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);
    const res = await listSupportSessions(school.id);
    setIsLoading(false);

    if (res.error) {
      setErrorMessage(res.error.message);
      setSessions([]);
      return;
    }

    setSessions(res.data);
  }, [isGuestMode, canMutateRealData, school?.id]);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  async function handleScheduleSession(event: FormEvent) {
    event.preventDefault();
    if (!school?.id || isPreviewActive || isGuestMode) return;

    setFormError(null);
    setIsSubmitting(true);

    const parsedDate = new Date(scheduledFor);
    if (Number.isNaN(parsedDate.getTime())) {
      setIsSubmitting(false);
      setFormError('Please select a valid date and time.');
      return;
    }

    const res = await createSupportSession({
      schoolId: school.id,
      studentLabel: studentLabel.trim() || 'Student Check-In',
      topic,
      notes,
      scheduledFor: parsedDate.toISOString(),
    });

    setIsSubmitting(false);

    if (res.error) {
      setFormError(res.error.message);
      return;
    }

    setStudentLabel('');
    setTopic('');
    setScheduledFor('');
    setNotes('');
    setIsModalOpen(false);
    await loadSessions();
  }

  async function handleStatusChange(
    sessionId: string,
    nextStatus: SupportSessionStatus,
  ) {
    if (isPreviewActive || isGuestMode) return;
    const res = await updateSupportSessionStatus(sessionId, nextStatus);
    if (res.error) {
      setErrorMessage(res.error.message);
      return;
    }
    setSessions((prev) =>
      prev.map((item) => (item.id === sessionId ? res.data : item)),
    );
  }

  async function handleDelete(sessionId: string) {
    if (isPreviewActive || isGuestMode) return;
    const res = await deleteSupportSession(sessionId);
    if (res.error) {
      setErrorMessage(res.error.message);
      return;
    }
    setSessions((prev) => prev.filter((item) => item.id !== sessionId));
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
            Support Sessions
          </h2>
          <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
            Student counselling appointments and check-ins.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadSessions()}
            disabled={isLoading}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          {canManageSessions && (
            <Button
              size="sm"
              onClick={() => {
                if (isGuestMode) return;
                setFormError(null);
                setIsModalOpen(true);
              }}
              disabled={!canMutateRealData || isGuestMode}
              title={isGuestMode ? GUEST_READONLY_NOTICE : undefined}
            >
              <Plus className="h-3.5 w-3.5" />
              Schedule Session
            </Button>
          )}
        </div>
      </div>

      {isGuestMode && (
        <div className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-3.5 py-2 text-xs text-cyan-800 dark:text-cyan-300">
          Sample support sessions preview &mdash; {GUEST_READONLY_NOTICE}
        </div>
      )}

      {errorMessage && (
        <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-400">
          {errorMessage}
        </div>
      )}

      {sessions.length === 0 && !isLoading ? (
        <Card>
          <EmptyModuleState
            icon={CalendarClock}
            title="No scheduled sessions"
            description="Counselling appointments and wellness check-ins scheduled for your school will appear here."
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {sessions.map((session) => {
            const meta = STATUS_META[session.status];
            return (
              <Card key={session.id} className="flex flex-col justify-between gap-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant={meta.variant}>{meta.label}</Badge>
                    <span className="font-mono text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                      {formatDateTime(session.scheduled_for)}
                    </span>
                  </div>
                  <h3 className="break-words text-sm font-semibold text-zinc-900 [overflow-wrap:anywhere] dark:text-[#FAFAFA]">
                    {session.topic}
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
                    Student: <span className="text-zinc-700 dark:text-zinc-200">{session.student_label || 'Student Check-In'}</span>
                    {' '}&middot; Counsellor: {session.counsellor_name}
                  </p>
                  {session.notes && (
                    <p className="break-words text-xs text-zinc-600 [overflow-wrap:anywhere] dark:text-zinc-400">
                      {session.notes}
                    </p>
                  )}
                </div>

                {canManageSessions && !isPreviewActive && !isGuestMode && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 pt-2.5 dark:border-[#27272A]">
                    <div className="flex items-center gap-1.5">
                      {session.status !== 'completed' && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            void handleStatusChange(session.id, 'completed')
                          }
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                          Complete
                        </Button>
                      )}
                      {session.status === 'scheduled' && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            void handleStatusChange(session.id, 'cancelled')
                          }
                        >
                          <XCircle className="h-3.5 w-3.5 text-amber-500" />
                          Cancel
                        </Button>
                      )}
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void handleDelete(session.id)}
                      aria-label={`Delete session ${session.topic}`}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-rose-400" />
                    </Button>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <AnimatePresence>
        {isModalOpen && (
          <motion.div
            variants={modalBackdropVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={() => setIsModalOpen(false)}
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Schedule support session"
              variants={modalContentVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              onClick={(e) => e.stopPropagation()}
              className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-2xl rounded-b-none border border-zinc-200 bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:max-h-[85dvh] sm:rounded-xl sm:pb-5 dark:border-[#27272A] dark:bg-[#111113]"
            >
            <div className="flex items-center justify-between border-b border-zinc-200 pb-3 dark:border-[#27272A]">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                Schedule Support Session
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="Close modal"
                className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded p-1 text-zinc-400 hover:text-zinc-900 sm:min-h-0 sm:min-w-0 dark:hover:text-[#FAFAFA]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleScheduleSession(e)}
              className="mt-4 space-y-3"
            >
              <div>
                <label
                  htmlFor="session-student"
                  className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Student ID or Initials
                </label>
                <input
                  id="session-student"
                  type="text"
                  value={studentLabel}
                  onChange={(e) => setStudentLabel(e.target.value)}
                  placeholder="e.g. STU-1002 or Case SC-4812"
                  className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-emerald-500 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                />
              </div>

              <div>
                <label
                  htmlFor="session-topic"
                  className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Session Topic
                </label>
                <input
                  id="session-topic"
                  type="text"
                  required
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="Follow-up check-in"
                  className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-emerald-500 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                />
              </div>

              <div>
                <label
                  htmlFor="session-when"
                  className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Date & Time
                </label>
                <input
                  id="session-when"
                  type="datetime-local"
                  required
                  value={scheduledFor}
                  onChange={(e) => setScheduledFor(e.target.value)}
                  className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-emerald-500 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                />
              </div>

              <div>
                <label
                  htmlFor="session-notes"
                  className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Agenda / Notes
                </label>
                <textarea
                  id="session-notes"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional check-in notes..."
                  className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-emerald-500 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                />
              </div>

              {formError && (
                <p className="text-xs text-rose-400">{formError}</p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setIsModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={isSubmitting}>
                  {isSubmitting ? 'Scheduling...' : 'Save Session'}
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
