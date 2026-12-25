import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CalendarCheck,
  CalendarDays,
  MapPin,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspaceIdentity } from '../hooks/useWorkspaceIdentity';
import {
  GUEST_READONLY_NOTICE,
  GUEST_SAMPLE_EVENTS,
} from '../lib/guestDemoData';
import {
  feedbackVariants,
  modalBackdropVariants,
  modalContentVariants,
} from '../lib/motion';
import {
  createEvent,
  deleteEvent,
  listEvents,
  toggleEventRsvp,
  type EventWithRsvp,
} from '../services';
import { AnimatedTabs } from '../components/ui/AnimatedTabs';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyModuleState } from '../components/ui/EmptyModuleState';

const EVENT_VIEWS = ['Upcoming', 'Past'] as const;

function formatEventDate(isoString: string): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function EventsPage() {
  const { school, activeAcademicYear } = useAuth();
  const {
    activeRole,
    permissions,
    canMutateRealData,
    isPreviewActive,
    isGuestMode,
  } = useWorkspaceIdentity();

  const [selectedView, setSelectedView] =
    useState<(typeof EVENT_VIEWS)[number]>('Upcoming');
  const [events, setEvents] = useState<EventWithRsvp[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busyRsvpId, setBusyRsvpId] = useState<string | null>(null);

  // Add Event Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const canSchedule =
    permissions.isSuperAdmin ||
    activeRole === 'teacher' ||
    activeRole === 'administrator' ||
    activeRole === 'principal' ||
    activeRole === 'super_admin';

  const loadEvents = useCallback(async () => {
    if (isGuestMode) {
      setErrorMessage(null);
      setEvents(selectedView === 'Upcoming' ? GUEST_SAMPLE_EVENTS : []);
      return;
    }
    if (!canMutateRealData || !school?.id) {
      setEvents([]);
      return;
    }
    setIsLoading(true);
    setErrorMessage(null);
    const res = await listEvents(school.id, selectedView);
    setIsLoading(false);
    if (res.error) {
      setErrorMessage(res.error.message);
      return;
    }
    setEvents(res.data);
  }, [canMutateRealData, isGuestMode, school?.id, selectedView]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  const handleSchedule = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    if (!canMutateRealData || !school?.id) {
      setFormError('Sign in with an active staff profile to schedule events.');
      return;
    }

    const parsedDate = new Date(startsAt);
    if (Number.isNaN(parsedDate.getTime())) {
      setFormError('Provide a valid start date and time.');
      return;
    }

    setIsSubmitting(true);
    const res = await createEvent({
      schoolId: school.id,
      academicYearId: activeAcademicYear?.id ?? null,
      title,
      location,
      description,
      startsAt: parsedDate.toISOString(),
    });
    setIsSubmitting(false);

    if (res.error) {
      setFormError(res.error.message);
      return;
    }

    setTitle('');
    setLocation('');
    setStartsAt('');
    setDescription('');
    setIsModalOpen(false);
    void loadEvents();
  };

  const handleRsvp = async (item: EventWithRsvp) => {
    if (!canMutateRealData || !school?.id || busyRsvpId === item.id) return;
    setBusyRsvpId(item.id);
    const res = await toggleEventRsvp(item.id, school.id);
    setBusyRsvpId(null);

    if (res.error) {
      setErrorMessage(res.error.message);
      return;
    }

    setEvents((prev) =>
      prev.map((ev) =>
        ev.id === item.id
          ? { ...ev, has_rsvped: res.data.rsvped, rsvp_count: res.data.rsvpCount }
          : ev,
      ),
    );
  };

  const handleDelete = async (eventId: string) => {
    if (!canSchedule || !canMutateRealData) return;
    const res = await deleteEvent(eventId);
    if (res.error) {
      setErrorMessage(res.error.message);
      return;
    }
    setEvents((prev) => prev.filter((e) => e.id !== eventId));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
            Events
          </h2>
          <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
            School assemblies, term dates, and campus events.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadEvents()}
            isLoading={isLoading}
            disabled={!canMutateRealData}
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            Refresh
          </Button>
          {canSchedule && (
            <Button
              onClick={() => {
                setFormError(null);
                setIsModalOpen(true);
              }}
              disabled={!canMutateRealData}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add Event
            </Button>
          )}
        </div>
      </div>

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

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-8">
          <AnimatedTabs
            tabs={EVENT_VIEWS}
            activeTab={selectedView}
            onChange={setSelectedView}
            ariaLabel="Event schedule filter"
          />

          {isPreviewActive ? (
            <Card>
              <EmptyModuleState
                icon={CalendarDays}
                title="Authentication required"
                description="Sign in with your school account to view upcoming campus events."
                statusLabel="Sign in required"
              />
            </Card>
          ) : events.length === 0 ? (
            <Card>
              <EmptyModuleState
                icon={CalendarDays}
                title={`No ${selectedView.toLowerCase()} events`}
                description="School calendar events will appear here once scheduled."
              />
            </Card>
          ) : (
            <div className="space-y-3">
              {events.map((item) => (
                <article
                  key={item.id}
                  className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-zinc-900/80"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="font-mono text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                        {formatEventDate(item.starts_at)}
                      </div>
                      <h3 className="text-sm font-semibold text-zinc-900 break-words [overflow-wrap:anywhere] dark:text-[#FAFAFA]">
                        {item.title}
                      </h3>
                      {item.location && (
                        <p className="inline-flex items-center gap-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                          <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>{item.location}</span>
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!canMutateRealData || busyRsvpId === item.id}
                        onClick={() => void handleRsvp(item)}
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                          item.has_rsvped
                            ? 'border-emerald-500 bg-emerald-500 text-zinc-950'
                            : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300'
                        }`}
                      >
                        <CalendarCheck className="h-3 w-3" aria-hidden="true" />
                        <span>{item.has_rsvped ? 'Going' : 'RSVP'}</span>
                        <span>({item.rsvp_count})</span>
                      </button>

                      {canSchedule && canMutateRealData && (
                        <button
                          type="button"
                          onClick={() => void handleDelete(item.id)}
                          title="Delete event"
                          className="cursor-pointer rounded p-1 text-rose-500 hover:bg-rose-500/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>

                  {item.description && (
                    <p className="mt-2.5 whitespace-pre-wrap text-xs leading-relaxed text-zinc-600 break-words [overflow-wrap:anywhere] dark:text-zinc-400">
                      {item.description}
                    </p>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-4">
          <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-white/10 dark:bg-zinc-900/80">
            <div className="border-b border-zinc-200 px-3.5 py-2.5 dark:border-white/10">
              <h3 className="text-xs font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
                Academic Year Window
              </h3>
            </div>
            {activeAcademicYear ? (
              <dl className="divide-y divide-zinc-200 text-xs dark:divide-white/10">
                <div className="flex items-center justify-between px-3.5 py-2">
                  <dt className="text-zinc-500 dark:text-[#A1A1AA]">Year</dt>
                  <dd className="font-mono font-medium text-zinc-900 dark:text-[#FAFAFA]">
                    {activeAcademicYear.year_name}
                  </dd>
                </div>
                <div className="flex items-center justify-between px-3.5 py-2">
                  <dt className="text-zinc-500 dark:text-[#A1A1AA]">Start</dt>
                  <dd className="font-mono font-medium text-zinc-900 dark:text-[#FAFAFA]">
                    {activeAcademicYear.start_date}
                  </dd>
                </div>
                <div className="flex items-center justify-between px-3.5 py-2">
                  <dt className="text-zinc-500 dark:text-[#A1A1AA]">End</dt>
                  <dd className="font-mono font-medium text-zinc-900 dark:text-[#FAFAFA]">
                    {activeAcademicYear.end_date}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="px-3.5 py-4 text-xs text-zinc-500 dark:text-[#A1A1AA]">
                No active academic year linked.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Add Event Modal */}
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
              aria-label="Schedule campus event"
              variants={modalContentVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              onClick={(e) => e.stopPropagation()}
              className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-2xl rounded-b-none border border-zinc-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-xl sm:max-h-[85dvh] sm:rounded-xl sm:pb-0 dark:border-[#27272A] dark:bg-[#111113]"
            >
              <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-[#27272A]">
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                  Schedule Campus Event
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

              <form onSubmit={(e) => void handleSchedule(e)} className="space-y-3.5 p-4">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]">
                    Event Title
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={160}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Annual Science Exhibition"
                    className="h-9 w-full rounded-md border border-zinc-200 bg-white px-3 text-xs text-zinc-900 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]">
                      Date &amp; Time
                    </label>
                    <input
                      type="datetime-local"
                      required
                      value={startsAt}
                      onChange={(e) => setStartsAt(e.target.value)}
                      className="h-9 w-full rounded-md border border-zinc-200 bg-white px-2.5 font-mono text-xs text-zinc-900 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]">
                      Location
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="Main Auditorium"
                      className="h-9 w-full rounded-md border border-zinc-200 bg-white px-3 text-xs text-zinc-900 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]">
                    Description (optional)
                  </label>
                  <textarea
                    rows={3}
                    maxLength={2000}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Agenda, participants, or preparation guidelines..."
                    className="w-full resize-y rounded-md border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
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
                  <Button type="submit" isLoading={isSubmitting} loadingText="Saving…">
                    Schedule Event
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
