import { useState } from 'react';
import {
  BarChart3,
  Check,
  EyeOff,
  FileText,
  Lock,
  Megaphone,
  Pencil,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { cn } from '../../lib/cn';
import {
  GRIEVANCE_CATEGORIES,
  getGrievanceCategoryLabel,
  mapRelayCategoryToGrievanceCategory,
} from '../../services';
import {
  RELAY_DRAFT_CATEGORIES,
  RELAY_DRAFT_PRIORITIES,
  RELAY_DRAFT_PRIVACY_MODES,
  type RelayDraftData,
  type RelayDraftKind,
  type RelayDraftPriority,
  type RelayDraftPrivacy,
} from '../../lib/relayCommands';
import type { GrievanceCategory } from '../../types/database';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';

interface RelayDraftCardProps {
  draft: RelayDraftData;
  onUpdateDraft: (updated: RelayDraftData) => void;
  onConfirmSubmit: (draft: RelayDraftData) => Promise<string | void> | string | void;
}

const DRAFT_KIND_META: Record<
  RelayDraftKind,
  { label: string; actionLabel: string; icon: typeof ShieldAlert }
> = {
  report: {
    label: 'Grievance Draft',
    actionLabel: 'Confirm & Submit Ticket',
    icon: ShieldAlert,
  },
  notice: {
    label: 'Notice Draft',
    actionLabel: 'Confirm & Submit Notice',
    icon: Megaphone,
  },
  poll: {
    label: 'Poll Draft',
    actionLabel: 'Confirm & Submit Poll',
    icon: BarChart3,
  },
  summary: {
    label: 'Summary Brief',
    actionLabel: 'Confirm & Save Brief',
    icon: FileText,
  },
};

function priorityDotClass(priority: RelayDraftPriority): string {
  switch (priority) {
    case 'Urgent':
      return 'bg-rose-500';
    case 'High':
      return 'bg-amber-500';
    case 'Medium':
      return 'bg-emerald-500';
    case 'Low':
    default:
      return 'bg-zinc-400 dark:bg-zinc-500';
  }
}

function PrivacyIcon({ mode }: { mode: RelayDraftPrivacy }) {
  if (mode === 'Anonymous') {
    return <EyeOff className="h-3 w-3 text-emerald-500" aria-hidden="true" />;
  }
  if (mode === 'Private (Named)' || mode === 'Staff Only') {
    return <Lock className="h-3 w-3 text-zinc-500 dark:text-[#A1A1AA]" aria-hidden="true" />;
  }
  return <Users className="h-3 w-3 text-zinc-500 dark:text-[#A1A1AA]" aria-hidden="true" />;
}

/**
 * Interactive structured draft card embedded inside the Relay AI thread.
 * Supports inline editing of Category, Priority, Privacy Mode, Title, and Details
 * as well as one-click confirmation.
 */
export function RelayDraftCard({
  draft,
  onUpdateDraft,
  onConfirmSubmit,
}: RelayDraftCardProps) {
  const isReport = draft.kind === 'report';
  const resolvedReportCategory = isReport
    ? mapRelayCategoryToGrievanceCategory(draft.category, draft.summary)
    : null;

  const [isEditing, setIsEditing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [titleValue, setTitleValue] = useState(draft.title);
  const [summaryValue, setSummaryValue] = useState(draft.summary);
  const [categoryValue, setCategoryValue] = useState(
    resolvedReportCategory ?? draft.category,
  );
  const [priorityValue, setPriorityValue] = useState<RelayDraftPriority>(
    draft.priority,
  );
  const [privacyValue, setPrivacyValue] = useState<RelayDraftPrivacy>(
    draft.privacyMode,
  );

  const meta = DRAFT_KIND_META[draft.kind];
  const KindIcon = meta.icon;
  const isSubmitted = draft.status === 'submitted';

  const displayCategoryLabel = isReport && resolvedReportCategory
    ? getGrievanceCategoryLabel(resolvedReportCategory)
    : draft.category;

  const startEditing = () => {
    setTitleValue(draft.title);
    setSummaryValue(draft.summary);
    setCategoryValue(
      isReport
        ? mapRelayCategoryToGrievanceCategory(draft.category, draft.summary)
        : draft.category,
    );
    setPriorityValue(draft.priority);
    setPrivacyValue(draft.privacyMode);
    setSubmitError(null);
    setIsEditing(true);
  };

  const handleSaveEdit = () => {
    onUpdateDraft({
      ...draft,
      title: titleValue.trim() || draft.title,
      summary: summaryValue.trim() || draft.summary,
      category: categoryValue,
      priority: priorityValue,
      privacyMode: privacyValue,
    });
    setIsEditing(false);
  };

  const handleConfirmClick = async () => {
    if (isSubmitting || isSubmitted) return;
    setSubmitError(null);
    setIsSubmitting(true);
    try {
      const errorMsg = await onConfirmSubmit(draft);
      if (typeof errorMsg === 'string' && errorMsg.trim()) {
        setSubmitError(errorMsg);
      }
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Unable to submit draft.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      data-testid="relay-draft-card"
      className="mt-3 overflow-hidden rounded-md border border-zinc-200 bg-zinc-50/70 dark:border-[#27272A] dark:bg-[#111113]"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-white px-3 py-2 dark:border-[#27272A] dark:bg-[#18181B]">
        <div className="flex items-center gap-2">
          <KindIcon
            className={cn(
              'h-3.5 w-3.5',
              isSubmitted ? 'text-emerald-500' : 'text-zinc-500 dark:text-[#A1A1AA]',
            )}
            aria-hidden="true"
          />
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-700 dark:text-[#FAFAFA]">
            {meta.label}
          </span>
          {draft.slashCommand && (
            <span className="rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#A1A1AA]">
              {draft.slashCommand}
            </span>
          )}
        </div>

        <Badge variant={isSubmitted ? 'emerald' : 'neutral'}>
          {isSubmitted && draft.trackingCode ? (
            <>
              <Check className="h-3 w-3" aria-hidden="true" />
              <span>{draft.trackingCode} · Submitted</span>
            </>
          ) : (
            <span>Draft Preview</span>
          )}
        </Badge>
      </div>

      {isEditing ? (
        <div className="space-y-3 p-3">
          <div className="space-y-1">
            <label className="block font-mono text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              Title
            </label>
            <input
              type="text"
              value={titleValue}
              onChange={(e) => setTitleValue(e.target.value)}
              className="h-8 w-full rounded-md border border-zinc-200 bg-white px-2.5 text-xs text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
            />
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="block font-mono text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                Category
              </label>
              <select
                value={categoryValue}
                onChange={(e) => setCategoryValue(e.target.value)}
                className="h-8 w-full rounded-md border border-zinc-200 bg-white px-2 text-xs text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
              >
                {isReport
                  ? GRIEVANCE_CATEGORIES.map((cat) => (
                      <option key={cat.value} value={cat.value as GrievanceCategory}>
                        {cat.label}
                      </option>
                    ))
                  : RELAY_DRAFT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
              </select>
            </div>

            <div className="space-y-1">
              <span className="block font-mono text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                Priority
              </span>
              <div className="flex flex-wrap gap-1">
                {RELAY_DRAFT_PRIORITIES.map((prio) => (
                  <button
                    key={prio}
                    type="button"
                    onClick={() => setPriorityValue(prio)}
                    className={cn(
                      'inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-[11px] transition-colors',
                      priorityValue === prio
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#A1A1AA] dark:hover:bg-[#18181B]',
                    )}
                  >
                    <span
                      className={cn('h-1.5 w-1.5 rounded-full', priorityDotClass(prio))}
                      aria-hidden="true"
                    />
                    <span>{prio}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <span className="block font-mono text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              Privacy Mode
            </span>
            <div className="flex flex-wrap gap-1">
              {RELAY_DRAFT_PRIVACY_MODES.map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setPrivacyValue(mode)}
                  className={cn(
                    'inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors',
                    privacyValue === mode
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-100 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#A1A1AA] dark:hover:bg-[#18181B]',
                  )}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <label className="block font-mono text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              Details
            </label>
            <textarea
              rows={2}
              value={summaryValue}
              onChange={(e) => setSummaryValue(e.target.value)}
              className="w-full rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIsEditing(false)}
            >
              <X className="h-3 w-3" aria-hidden="true" />
              Cancel
            </Button>
            <Button variant="secondary" size="sm" onClick={handleSaveEdit}>
              <Check className="h-3 w-3 text-emerald-500" aria-hidden="true" />
              Save Draft
            </Button>
          </div>
        </div>
      ) : (
        <>
          {/* Body Preview */}
          <div className="space-y-1.5 px-3 py-2.5">
            <div className="text-xs font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
              {draft.title}
            </div>
            <p className="text-xs leading-relaxed text-zinc-600 dark:text-[#A1A1AA]">
              {draft.summary}
            </p>
            {draft.mentions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1 pt-1">
                <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                  Context:
                </span>
                {draft.mentions.map((tag) => (
                  <span
                    key={tag}
                    className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-emerald-700 dark:border-[#27272A] dark:bg-[#09090B] dark:text-emerald-400"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Flush Metadata Cells */}
          <div className="grid grid-cols-1 divide-y divide-zinc-200 border-t border-zinc-200 bg-white sm:grid-cols-3 sm:divide-x sm:divide-y-0 dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#09090B]">
            <div className="px-3 py-2">
              <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                Category
              </div>
              <div className="mt-0.5 text-xs font-medium text-zinc-800 dark:text-[#FAFAFA]">
                {displayCategoryLabel}
              </div>
            </div>

            <div className="px-3 py-2">
              <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                Priority
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 font-mono text-xs font-medium text-zinc-800 dark:text-[#FAFAFA]">
                <span
                  className={cn(
                    'h-1.5 w-1.5 rounded-full',
                    priorityDotClass(draft.priority),
                  )}
                  aria-hidden="true"
                />
                <span>{draft.priority}</span>
              </div>
            </div>

            <div className="px-3 py-2">
              <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                Privacy Mode
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-zinc-800 dark:text-[#FAFAFA]">
                <PrivacyIcon mode={draft.privacyMode} />
                <span>{draft.privacyMode}</span>
              </div>
            </div>
          </div>

          {/* Card Footer Actions */}
          {submitError && (
            <div className="border-t border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              {submitError}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 bg-zinc-50/80 px-3 py-2 dark:border-[#27272A] dark:bg-[#111113]">
            {isSubmitted ? (
              <div className="flex items-center gap-2 font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {isReport
                    ? `Filed to Grievances (${draft.trackingCode}) — tag via @${draft.trackingCode}.`
                    : `Logged in Relay session (${draft.trackingCode}) — ready to tag via @${draft.trackingCode}.`}
                </span>
              </div>
            ) : (
              <>
                <span className="font-mono text-[10px] text-zinc-400 dark:text-zinc-500">
                  Review fields before confirming
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={startEditing}
                    disabled={isSubmitting}
                  >
                    <Pencil className="h-3 w-3" aria-hidden="true" />
                    Edit
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    isLoading={isSubmitting}
                    loadingText="Submitting"
                    onClick={() => void handleConfirmClick()}
                  >
                    <Check className="h-3 w-3" aria-hidden="true" />
                    Confirm &amp; Submit
                  </Button>
                </div>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
