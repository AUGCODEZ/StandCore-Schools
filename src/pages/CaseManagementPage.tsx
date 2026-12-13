import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  FileText,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspaceIdentity } from '../hooks/useWorkspaceIdentity';
import {
  GUEST_READONLY_NOTICE,
  GUEST_SAMPLE_CASE_NOTES,
  GUEST_SAMPLE_SCHOOL,
} from '../lib/guestDemoData';
import {
  GRIEVANCE_STATUS_OPTIONS,
  getGrievanceCategoryLabel,
  getGrievanceStatusMeta,
  listGrievancesForRole,
  updateGrievanceStatus,
  type GrievanceWithHistory,
} from '../services';
import type { GrievanceStatus } from '../types/database';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyModuleState } from '../components/ui/EmptyModuleState';

function formatTimestamp(isoString: string): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function CaseManagementPage() {
  const { user, school } = useAuth();
  const {
    activeRole,
    permissions,
    isPreviewActive,
    isGuestMode,
    canMutateRealData,
  } = useWorkspaceIdentity();

  const [cases, setCases] = useState<GrievanceWithHistory[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<'active' | 'resolved' | 'all'>('active');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [nextStatus, setNextStatus] = useState<GrievanceStatus>('in_progress');
  const [caseNote, setCaseNote] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadCases = useCallback(async () => {
    if (isGuestMode) {
      setErrorMessage(null);
      setCases(GUEST_SAMPLE_CASE_NOTES);
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);
    const res = await listGrievancesForRole({
      role: activeRole,
      canAccessGrievances: permissions.canAccessGrievances,
      userId: user?.id ?? null,
      schoolId: school?.id ?? null,
      useDemoFallback: !canMutateRealData,
    });
    setIsLoading(false);

    if (res.error) {
      setErrorMessage(res.error.message);
      setCases([]);
      return;
    }

    setCases(res.data);
  }, [
    isGuestMode,
    activeRole,
    canMutateRealData,
    permissions.canAccessGrievances,
    school?.id,
    user?.id,
  ]);

  useEffect(() => {
    void loadCases();
  }, [loadCases]);

  const filteredCases = cases.filter((entry) => {
    const status = entry.grievance.status;
    if (filterMode === 'active') {
      return status === 'submitted' || status === 'in_progress';
    }
    if (filterMode === 'resolved') {
      return status === 'resolved' || status === 'invalid_closed';
    }
    return true;
  });

  const activeCase =
    filteredCases.find((entry) => entry.grievance.id === selectedId) ??
    filteredCases[0] ??
    null;

  useEffect(() => {
    if (activeCase) {
      setNextStatus(activeCase.grievance.status);
    }
  }, [activeCase]);

  const hasCaseAccess =
    (activeRole === 'counsellor' && permissions.canAccessGrievances) ||
    (isGuestMode && (activeRole === 'teacher' || activeRole === 'principal'));

  if (!hasCaseAccess) {
    return (
      <Card className="mx-auto max-w-xl space-y-2.5">
        <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
          <Lock className="h-4 w-4" aria-hidden="true" />
          <h2 className="text-sm font-semibold tracking-tight">
            Permission Required
          </h2>
        </div>
        <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
          Confidential case notes require a counsellor account with{' '}
          <code className="font-mono">can_access_grievances</code> enabled.
        </p>
      </Card>
    );
  }

  async function handleSaveCaseNote(event: FormEvent) {
    event.preventDefault();
    if (!activeCase || isPreviewActive || isGuestMode) return;

    setErrorMessage(null);
    setFeedback(null);
    setIsSaving(true);

    const res = await updateGrievanceStatus({
      grievance: activeCase.grievance,
      nextStatus,
      note: caseNote,
      actorId: user?.id ?? null,
      useDemoFallback: !canMutateRealData,
    });

    setIsSaving(false);

    if (res.error) {
      setErrorMessage(res.error.message);
      return;
    }

    setCaseNote('');
    setFeedback(`Case ${activeCase.grievance.tracking_code} updated.`);
    setCases((prev) =>
      prev.map((item) =>
        item.grievance.id === activeCase.grievance.id ? res.data : item,
      ),
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
            Case Notes
          </h2>
          <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
            Confidential notes and follow-ups for assigned student cases.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-md border border-zinc-200 bg-white p-0.5 dark:border-[#27272A] dark:bg-[#111113]">
            {(['active', 'resolved', 'all'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilterMode(tab)}
                className={`cursor-pointer rounded px-2.5 py-1 text-xs font-medium capitalize transition-colors ${
                  filterMode === tab
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'text-zinc-500 hover:text-zinc-900 dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadCases()}
            disabled={isLoading}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      <div className="flex items-center gap-2.5 rounded-md border border-zinc-200 bg-white px-3.5 py-2.5 text-xs dark:border-[#27272A] dark:bg-[#111113]">
        <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-500" />
        <span className="text-zinc-600 dark:text-[#A1A1AA]">
          Case files are strictly scoped to {isGuestMode ? GUEST_SAMPLE_SCHOOL.name : (school?.name ?? 'your school')} and visible only to authorized counsellors and school principals.
        </span>
      </div>

      {isGuestMode && (
        <div className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-3.5 py-2 text-xs text-cyan-800 dark:text-cyan-300">
          Sample case notes preview &mdash; {GUEST_READONLY_NOTICE}
        </div>
      )}

      {errorMessage && (
        <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-400">
          {errorMessage}
        </div>
      )}

      {feedback && (
        <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-400">
          {feedback}
        </div>
      )}

      {filteredCases.length === 0 && !isLoading ? (
        <Card>
          <EmptyModuleState
            icon={ShieldAlert}
            title="No assigned cases"
            description="Student grievance cases matching this filter will appear here."
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-2 lg:col-span-5">
            {filteredCases.map((entry) => {
              const g = entry.grievance;
              const statusMeta = getGrievanceStatusMeta(g.status);
              const isSelected = activeCase?.grievance.id === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setSelectedId(g.id)}
                  className={`w-full cursor-pointer rounded-md border p-3 text-left transition-colors ${
                    isSelected
                      ? 'border-emerald-500/50 bg-emerald-500/5 dark:bg-emerald-500/10'
                      : 'border-zinc-200 bg-white hover:border-zinc-300 dark:border-[#27272A] dark:bg-[#111113] dark:hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                      {g.tracking_code}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {g.is_sensitive && <Badge variant="amber">Sensitive</Badge>}
                      <Badge variant={statusMeta.badgeVariant}>
                        {statusMeta.label}
                      </Badge>
                    </div>
                  </div>
                  <p className="mt-1.5 line-clamp-1 break-words text-sm font-semibold text-zinc-900 [overflow-wrap:anywhere] dark:text-[#FAFAFA]">
                    {g.title}
                  </p>
                  <p className="mt-1 text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                    {getGrievanceCategoryLabel(g.category)} &middot;{' '}
                    {formatTimestamp(g.created_at)}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-7">
            {activeCase && (
              <Card className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-zinc-200 pb-3 dark:border-[#27272A]">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-emerald-500">
                        {activeCase.grievance.tracking_code}
                      </span>
                      <Badge variant="neutral">
                        {getGrievanceCategoryLabel(activeCase.grievance.category)}
                      </Badge>
                      {activeCase.grievance.is_anonymous && (
                        <Badge variant="neutral">Anonymous Reporter</Badge>
                      )}
                    </div>
                    <h3 className="break-words text-sm font-semibold text-zinc-900 [overflow-wrap:anywhere] dark:text-[#FAFAFA]">
                      {activeCase.grievance.title}
                    </h3>
                  </div>
                  <Badge
                    variant={
                      getGrievanceStatusMeta(activeCase.grievance.status)
                        .badgeVariant
                    }
                  >
                    {getGrievanceStatusMeta(activeCase.grievance.status).label}
                  </Badge>
                </div>

                <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-zinc-600 [overflow-wrap:anywhere] dark:text-zinc-300">
                  {activeCase.grievance.description}
                </p>

                <div className="space-y-2 border-t border-zinc-200 pt-3 dark:border-[#27272A]">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                    <FileText className="h-3.5 w-3.5 text-emerald-500" />
                    Case Log ({activeCase.history.length})
                  </div>
                  {activeCase.history.length === 0 ? (
                    <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
                      No case notes recorded yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {activeCase.history.map((entry) => (
                        <div
                          key={entry.id}
                          className="rounded border border-zinc-200 bg-zinc-50 p-2.5 text-xs dark:border-[#27272A] dark:bg-[#09090B]"
                        >
                          <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                            <span className="font-mono uppercase">
                              {getGrievanceStatusMeta(entry.new_status).label}
                            </span>
                            <span>{formatTimestamp(entry.created_at)}</span>
                          </div>
                          {entry.note && (
                            <p className="mt-1 break-words text-zinc-700 [overflow-wrap:anywhere] dark:text-zinc-200">
                              {entry.note}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <form
                  onSubmit={(e) => void handleSaveCaseNote(e)}
                  className="space-y-3 border-t border-zinc-200 pt-3 dark:border-[#27272A]"
                >
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label
                        htmlFor="case-status"
                        className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-[#A1A1AA]"
                      >
                        Case Status
                      </label>
                      <select
                        id="case-status"
                        value={nextStatus}
                        onChange={(e) =>
                          setNextStatus(e.target.value as GrievanceStatus)
                        }
                        className="w-full rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:border-emerald-500 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                      >
                        {GRIEVANCE_STATUS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="case-note-input"
                      className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-[#A1A1AA]"
                    >
                      Confidential Case Note
                    </label>
                    <textarea
                      id="case-note-input"
                      rows={3}
                      value={caseNote}
                      onChange={(e) => setCaseNote(e.target.value)}
                      placeholder="Record follow-up observations, counselling referrals, or resolution steps..."
                      className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-emerald-500 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                    />
                  </div>

                  <div className="flex justify-end">
                    <Button
                      type="submit"
                      size="sm"
                      disabled={isSaving || isPreviewActive || isGuestMode}
                      title={isGuestMode ? GUEST_READONLY_NOTICE : undefined}
                    >
                      {isSaving ? 'Saving...' : 'Record Case Update'}
                    </Button>
                  </div>
                </form>
              </Card>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
