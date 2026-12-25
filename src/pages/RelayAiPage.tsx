import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  AtSign,
  BarChart3,
  Bot,
  EyeOff,
  FileCode2,
  FileText,
  Film,
  Image as ImageIcon,
  Megaphone,
  Paperclip,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { ROLE_META } from '../config/navigation';
import { useAuth } from '../context/AuthContext';
import { useWorkspaceIdentity } from '../hooks/useWorkspaceIdentity';
import { cn } from '../lib/cn';
import { GUEST_READONLY_NOTICE } from '../lib/guestDemoData';
import { feedbackVariants, FAST_TRANSITION } from '../lib/motion';
import {
  analyzePromptForDraft,
  applyTriggerInsertion,
  buildMentionContextBlock,
  detectTriggerAtCursor,
  extractStructuredDraftFromReply,
  filterSlashCommands,
  generateTrackingCode,
  getMentionCandidates,
  getRoleQuickChips,
  type RelayDraftData,
  type RelayMentionItem,
  type RelayRoleChip,
  type RelayRoleChipIcon,
  type RelaySessionTicket,
  type RelaySlashCommand,
} from '../lib/relayCommands';
import {
  formatFileSize,
  MAX_ATTACHMENTS_PER_MESSAGE,
  prepareRelayAttachment,
  type RelayAttachmentCategory,
  type RelayPreparedAttachment,
} from '../lib/relayFiles';
import {
  getGrievanceCategoryLabel,
  listGrievancesForRole,
  mapRelayCategoryToGrievanceCategory,
  sendRelayAiMessage,
  submitGrievance,
  trackRelayAiInteraction,
  type RelayChatMessage,
} from '../services';
import { RelayCommandPalette, type RelayPaletteMode } from '../components/relay/RelayCommandPalette';
import { RelayDraftCard } from '../components/relay/RelayDraftCard';
import { RelayMessageContent } from '../components/relay/RelayMessageContent';
import { Button } from '../components/ui/Button';
import { Tooltip } from '../components/ui/Tooltip';

interface RelayThread {
  id: string;
  title: string;
  messages: RelayChatMessage[];
}

const STARTER_PROMPTS: Record<string, readonly string[]> = {
  student: [
    'How does private grievance routing work?',
    'How should I structure a campus improvement suggestion?',
    'Help me organize my exam preparation schedule',
  ],
  teacher: [
    'Draft a notice for upcoming project submissions',
    'Write 3 concise poll questions for class feedback',
    'Outline a parent-teacher update note',
  ],
  administrator: [
    'Checklist for starting a new academic year',
    'Draft a school-wide attendance reminder',
    'Outline standard grievance triage steps',
  ],
  principal: [
    'Draft a start-of-term letter to parents',
    'Summarize key school metrics to review weekly',
    'Outline a staff policy announcement memo',
  ],
  counsellor: [
    'Structure a student check-in template',
    'Draft confidential grievance intake guidelines',
    'Suggest term wellbeing session topics',
  ],
};

function createEmptyThread(index: number): RelayThread {
  return {
    id: `thread-${Date.now()}-${index}`,
    title: 'New session',
    messages: [],
  };
}

function AttachmentIcon({ category }: { category: RelayAttachmentCategory }) {
  switch (category) {
    case 'image':
      return <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />;
    case 'video':
      return <Film className="h-3.5 w-3.5" aria-hidden="true" />;
    case 'audio':
      return <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />;
    case 'pdf':
      return <FileText className="h-3.5 w-3.5" aria-hidden="true" />;
    case 'document':
    default:
      return <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />;
  }
}

function RoleChipIcon({ icon }: { icon: RelayRoleChipIcon }) {
  switch (icon) {
    case 'eye-off':
      return <EyeOff className="h-3 w-3 text-emerald-500" aria-hidden="true" />;
    case 'shield-check':
      return <ShieldCheck className="h-3 w-3 text-emerald-500" aria-hidden="true" />;
    case 'megaphone':
      return <Megaphone className="h-3 w-3 text-zinc-500 dark:text-[#A1A1AA]" aria-hidden="true" />;
    case 'bar-chart':
      return <BarChart3 className="h-3 w-3 text-zinc-500 dark:text-[#A1A1AA]" aria-hidden="true" />;
    case 'at-sign':
      return <AtSign className="h-3 w-3 text-zinc-500 dark:text-[#A1A1AA]" aria-hidden="true" />;
    case 'file-text':
    default:
      return <FileText className="h-3 w-3 text-zinc-500 dark:text-[#A1A1AA]" aria-hidden="true" />;
  }
}

function renderUserPromptWithTokens(text: string) {
  const parts = text.split(/(^\/(?:report|notice|poll|summarize)\b|\B\/(?:report|notice|poll|summarize)\b|@(?:announcements|SC-[a-z0-9-]+)\b)/gi);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (/^\/(?:report|notice|poll|summarize)$/i.test(part) || /^@(?:announcements|SC-[a-z0-9-]+)$/i.test(part)) {
      return (
        <span
          key={idx}
          className="inline-block rounded border border-zinc-200 bg-white px-1 py-0.5 font-mono text-[11px] font-medium text-emerald-700 dark:border-[#27272A] dark:bg-[#09090B] dark:text-emerald-400"
        >
          {part}
        </span>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

export function RelayAiPage() {
  const { user, school, activeAcademicYear } = useAuth();
  const {
    activeRole,
    isAuthenticated,
    isPreviewActive,
    isGuestMode,
    permissions,
    canMutateRealData,
  } = useWorkspaceIdentity();
  const [threads, setThreads] = useState<RelayThread[]>(() => [
    createEmptyThread(1),
  ]);
  const [activeThreadId, setActiveThreadId] = useState<string>(
    () => threads[0]?.id ?? '',
  );
  const [promptInput, setPromptInput] = useState('');
  const [caretPos, setCaretPos] = useState<number>(0);
  const [dismissedTriggerKey, setDismissedTriggerKey] = useState<string | null>(null);
  const [paletteIndex, setPaletteIndex] = useState(0);
  const [sessionTickets, setSessionTickets] = useState<RelaySessionTicket[]>([]);
  const [pendingAttachments, setPendingAttachments] = useState<
    RelayPreparedAttachment[]
  >([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const promptInputRef = useRef<HTMLInputElement>(null);
  const prefersReducedMotion = useReducedMotion();

  const activeThread =
    threads.find((t) => t.id === activeThreadId) ?? threads[0];

  const prompts = STARTER_PROMPTS[activeRole] ?? STARTER_PROMPTS.student;
  const roleLabel = ROLE_META[activeRole].label;
  const roleChips = useMemo(
    () => getRoleQuickChips(activeRole, permissions.canAccessGrievances),
    [activeRole, permissions.canAccessGrievances],
  );

  const activeTrigger = useMemo(
    () => detectTriggerAtCursor(promptInput, caretPos),
    [promptInput, caretPos],
  );

  const triggerKey = activeTrigger
    ? `${activeTrigger.type}:${activeTrigger.startIndex}:${activeTrigger.query}`
    : null;

  const paletteMode: RelayPaletteMode | null = useMemo(() => {
    if (!activeTrigger || triggerKey === dismissedTriggerKey) {
      return null;
    }
    if (activeTrigger.type === 'slash') {
      return {
        type: 'slash',
        items: filterSlashCommands(activeTrigger.query),
      };
    }
    return {
      type: 'mention',
      items: getMentionCandidates({
        query: activeTrigger.query,
        activeRole,
        canAccessGrievances: permissions.canAccessGrievances,
        sessionTickets,
      }),
    };
  }, [
    activeTrigger,
    triggerKey,
    dismissedTriggerKey,
    activeRole,
    permissions.canAccessGrievances,
    sessionTickets,
  ]);

  useEffect(() => {
    setPaletteIndex(0);
  }, [triggerKey]);

  useEffect(() => {
    if (isGuestMode) return;
    const canViewTickets =
      activeRole === 'student' ||
      (activeRole !== 'teacher' &&
        activeRole !== 'super_admin' &&
        permissions.canAccessGrievances);

    if (!canViewTickets) return;

    let cancelled = false;
    void listGrievancesForRole({
      role: activeRole,
      canAccessGrievances: permissions.canAccessGrievances,
      userId: user?.id ?? null,
      schoolId: school?.id ?? null,
      useDemoFallback: !canMutateRealData && isPreviewActive,
    }).then((res) => {
      if (cancelled || res.error) return;
      const loadedTickets: RelaySessionTicket[] = res.data.map(({ grievance }) => ({
        code: grievance.tracking_code,
        title: grievance.title,
        category: getGrievanceCategoryLabel(grievance.category),
        priority: grievance.is_sensitive ? 'High' : 'Medium',
        privacyMode: grievance.is_anonymous ? 'Anonymous' : 'Private (Named)',
        status: 'Submitted',
      }));
      if (loadedTickets.length > 0) {
        setSessionTickets((prev) => {
          const seen = new Set(prev.map((p) => p.code));
          const merged = [...prev];
          for (const ticket of loadedTickets) {
            if (!seen.has(ticket.code)) {
              seen.add(ticket.code);
              merged.push(ticket);
            }
          }
          return merged;
        });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [
    activeRole,
    permissions.canAccessGrievances,
    user?.id,
    school?.id,
    canMutateRealData,
    isPreviewActive,
  ]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  }, [activeThread?.messages.length, isSending, prefersReducedMotion]);

  const handleFilesSelected = async (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    setErrorMessage(null);
    const remainingSlots =
      MAX_ATTACHMENTS_PER_MESSAGE - pendingAttachments.length;

    if (remainingSlots <= 0) {
      setErrorMessage(
        `Maximum ${MAX_ATTACHMENTS_PER_MESSAGE} attachments per message.`,
      );
      return;
    }

    const prepared: RelayPreparedAttachment[] = [];
    for (const file of incoming.slice(0, remainingSlots)) {
      const result = await prepareRelayAttachment(file);
      if (result.error) {
        setErrorMessage(result.error);
      } else if (result.attachment) {
        prepared.push(result.attachment);
      }
    }

    if (prepared.length > 0) {
      setPendingAttachments((prev) => [...prev, ...prepared]);
    }
  };

  const handleRemoveAttachment = (id: string) => {
    setPendingAttachments((prev) => prev.filter((item) => item.id !== id));
  };

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const files = event.clipboardData?.files;
    if (files && files.length > 0) {
      event.preventDefault();
      void handleFilesSelected(files);
    }
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!event.currentTarget.contains(event.relatedTarget as Node)) {
      setIsDragging(false);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (event.dataTransfer?.files && event.dataTransfer.files.length > 0) {
      void handleFilesSelected(event.dataTransfer.files);
    }
  };

  const handleNewThread = () => {
    const next = createEmptyThread(threads.length + 1);
    setThreads((prev) => [next, ...prev]);
    setActiveThreadId(next.id);
    setPendingAttachments([]);
    setErrorMessage(null);
  };

  const handleDeleteThread = (threadId: string) => {
    setThreads((prev) => {
      const remaining = prev.filter((t) => t.id !== threadId);
      if (remaining.length === 0) {
        const fresh = createEmptyThread(1);
        setActiveThreadId(fresh.id);
        return [fresh];
      }
      if (activeThreadId === threadId) {
        setActiveThreadId(remaining[0].id);
      }
      return remaining;
    });
  };

  const focusInputAt = (cursorPos: number) => {
    window.requestAnimationFrame(() => {
      const el = promptInputRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(cursorPos, cursorPos);
    });
  };

  const handleSelectSlash = (cmd: RelaySlashCommand) => {
    if (!activeTrigger || activeTrigger.type !== 'slash') return;
    const replacement =
      cmd.command === '/report' && activeRole === 'student'
        ? '/report [Anonymous]'
        : cmd.command;
    const { nextValue, nextCursor } = applyTriggerInsertion(
      promptInput,
      activeTrigger,
      replacement,
    );
    setPromptInput(nextValue);
    setCaretPos(nextCursor);
    setDismissedTriggerKey(null);
    focusInputAt(nextCursor);
  };

  const handleSelectMention = (mention: RelayMentionItem) => {
    if (!activeTrigger || activeTrigger.type !== 'mention') return;
    const { nextValue, nextCursor } = applyTriggerInsertion(
      promptInput,
      activeTrigger,
      mention.tag,
    );
    setPromptInput(nextValue);
    setCaretPos(nextCursor);
    setDismissedTriggerKey(null);
    focusInputAt(nextCursor);
  };

  const handleRoleChipClick = (chip: RelayRoleChip) => {
    setErrorMessage(null);
    setDismissedTriggerKey(null);
    if (chip.mode === 'send') {
      void sendMessage(chip.prompt, pendingAttachments);
      return;
    }
    setPromptInput(chip.prompt);
    const nextCursor = chip.prompt.length;
    setCaretPos(nextCursor);
    focusInputAt(nextCursor);
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!paletteMode) return;

    const itemCount = paletteMode.items.length;

    if (event.key === 'Escape') {
      event.preventDefault();
      if (triggerKey) setDismissedTriggerKey(triggerKey);
      return;
    }

    if (itemCount === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setPaletteIndex((prev) => (prev + 1) % itemCount);
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setPaletteIndex((prev) => (prev - 1 + itemCount) % itemCount);
      return;
    }

    if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault();
      const clampedIndex = Math.min(paletteIndex, itemCount - 1);
      if (paletteMode.type === 'slash') {
        handleSelectSlash(paletteMode.items[clampedIndex]);
      } else {
        handleSelectMention(paletteMode.items[clampedIndex]);
      }
    }
  };

  const handleUpdateDraft = (threadId: string, updatedDraft: RelayDraftData) => {
    setThreads((prev) =>
      prev.map((t) =>
        t.id === threadId
          ? {
              ...t,
              messages: t.messages.map((m) =>
                m.draft?.id === updatedDraft.id ? { ...m, draft: updatedDraft } : m,
              ),
            }
          : t,
      ),
    );
  };

  const handleConfirmDraft = async (
    threadId: string,
    draft: RelayDraftData,
  ): Promise<string | void> => {
    if (isGuestMode) {
      return GUEST_READONLY_NOTICE;
    }

    const useDemoFallback = !canMutateRealData && isPreviewActive;

    if (draft.kind === 'report') {
      const mappedCategory = mapRelayCategoryToGrievanceCategory(
        draft.category,
        draft.summary,
      );
      const isAnonymous = draft.privacyMode === 'Anonymous';

      const res = await submitGrievance({
        title: draft.title,
        category: mappedCategory,
        description: draft.summary,
        isAnonymous,
        schoolId: school?.id ?? null,
        academicYearId: activeAcademicYear?.id ?? null,
        userId: user?.id ?? null,
        useDemoFallback,
      });

      if (res.error) {
        return res.error.message;
      }

      const trackingCode = res.data.trackingCode;
      const submittedDraft: RelayDraftData = {
        ...draft,
        category: mappedCategory,
        status: 'submitted',
        trackingCode,
        submittedAt: res.data.grievance.created_at,
      };

      const confirmationMessage: RelayChatMessage = {
        id: `msg-${Date.now()}-confirmed`,
        role: 'assistant',
        content: `Grievance **${trackingCode}** submitted (${getGrievanceCategoryLabel(
          res.data.grievance.category,
        )} · ${res.data.grievance.is_anonymous ? 'Anonymous' : 'Named'}${
          res.data.grievance.is_sensitive ? ' · Restricted Oversight' : ''
        }). Track updates under My Grievances or reference @${trackingCode}.`,
      };

      setThreads((prev) =>
        prev.map((t) =>
          t.id === threadId
            ? {
                ...t,
                messages: [
                  ...t.messages.map((m) =>
                    m.draft?.id === submittedDraft.id
                      ? { ...m, draft: submittedDraft }
                      : m,
                  ),
                  confirmationMessage,
                ],
              }
            : t,
        ),
      );

      setSessionTickets((prev) => {
        if (prev.some((item) => item.code === trackingCode)) return prev;
        return [
          {
            code: trackingCode,
            title: submittedDraft.title,
            category: getGrievanceCategoryLabel(res.data.grievance.category),
            priority: submittedDraft.priority,
            privacyMode: submittedDraft.privacyMode,
            status: 'Submitted',
          },
          ...prev,
        ];
      });

      return;
    }

    const trackingCode = draft.trackingCode ?? generateTrackingCode(draft.kind);
    const submittedDraft: RelayDraftData = {
      ...draft,
      status: 'submitted',
      trackingCode,
      submittedAt: new Date().toISOString(),
    };

    handleUpdateDraft(threadId, submittedDraft);
  };

  const sendMessage = async (
    textToSend: string,
    attachmentsOverride?: RelayPreparedAttachment[],
  ) => {
    const trimmed = textToSend.trim();
    const attachmentsToSend = attachmentsOverride ?? pendingAttachments;

    if ((!trimmed && attachmentsToSend.length === 0) || isSending || !activeThread) {
      return;
    }

    setErrorMessage(null);

    const aiPromptContent = buildMentionContextBlock(trimmed, sessionTickets);
    const initialDraft = analyzePromptForDraft({
      prompt: trimmed,
      role: activeRole,
      attachmentCount: attachmentsToSend.length,
    });

    if (!isAuthenticated) {
      if ((isPreviewActive && initialDraft) || isGuestMode) {
        const userMessage: RelayChatMessage = {
          id: `msg-${Date.now()}-u`,
          role: 'user',
          content: aiPromptContent,
          displayContent: trimmed,
          ...(attachmentsToSend.length > 0 ? { attachments: attachmentsToSend } : {}),
        };
        const previewReply: RelayChatMessage = {
          id: `msg-${Date.now()}-a`,
          role: 'assistant',
          content: initialDraft
            ? 'Guest Preview Mode: structured draft prepared locally. Sign in with a verified school account to post or submit.'
            : 'Guest Preview Mode: Relay AI runs sample local walkthrough previews here. Sign in with a verified school account to send live requests or submit drafts.\n\n1. Open School Community to view sample campus threads (Options: #general | #academics | #clubs)\n2. Explore Announcements, Polls & Surveys, and upcoming Campus Events\n\nSuggestions: Try /notice | Try /poll | Sign in with School ID',
          ...(initialDraft ? { draft: initialDraft } : {}),
        };
        const fallbackTitle = trimmed || 'Guest Session';
        setPromptInput('');
        setCaretPos(0);
        setDismissedTriggerKey(null);
        setPendingAttachments([]);
        setThreads((prev) =>
          prev.map((t) =>
            t.id === activeThread.id
              ? {
                  ...t,
                  title:
                    t.messages.length === 0
                      ? fallbackTitle.slice(0, 34) +
                        (fallbackTitle.length > 34 ? '...' : '')
                      : t.title,
                  messages: [...activeThread.messages, userMessage, previewReply],
                }
              : t,
          ),
        );
        return;
      }

      setErrorMessage(
        'Sign in with a verified school account to send messages to Relay AI.',
      );
      return;
    }

    const userMessage: RelayChatMessage = {
      id: `msg-${Date.now()}-u`,
      role: 'user',
      content: aiPromptContent,
      displayContent: trimmed,
      ...(attachmentsToSend.length > 0 ? { attachments: attachmentsToSend } : {}),
    };
    const updatedMessages = [...activeThread.messages, userMessage];

    const fallbackTitle =
      trimmed ||
      (attachmentsToSend[0] ? `File: ${attachmentsToSend[0].name}` : 'Session');

    setPromptInput('');
    setCaretPos(0);
    setDismissedTriggerKey(null);
    setPendingAttachments([]);
    setThreads((prev) =>
      prev.map((t) =>
        t.id === activeThread.id
          ? {
              ...t,
              title:
                t.messages.length === 0
                  ? fallbackTitle.slice(0, 34) +
                    (fallbackTitle.length > 34 ? '...' : '')
                  : t.title,
              messages: updatedMessages,
            }
          : t,
      ),
    );

    setIsSending(true);
    void trackRelayAiInteraction(permissions.isSuperAdmin);
    const result = await sendRelayAiMessage(updatedMessages);
    setIsSending(false);

    if (result.error) {
      setErrorMessage(result.error.message);
      return;
    }

    const { cleanReply, draftOverride } = extractStructuredDraftFromReply(
      result.data.reply,
    );

    const resolvedDraft: RelayDraftData | undefined = initialDraft
      ? {
          ...initialDraft,
          ...(draftOverride ?? {}),
          mentions: initialDraft.mentions,
          slashCommand: initialDraft.slashCommand,
          status: 'draft',
        }
      : draftOverride
        ? {
            id: `draft-${Date.now()}`,
            kind: draftOverride.kind ?? 'summary',
            title: draftOverride.title ?? fallbackTitle,
            summary: draftOverride.summary ?? cleanReply.slice(0, 180),
            category: draftOverride.category ?? 'Academic',
            priority: draftOverride.priority ?? 'Medium',
            privacyMode:
              draftOverride.privacyMode ??
              (activeRole === 'student' ? 'Private (Named)' : 'School-Wide'),
            mentions: [],
            status: 'draft',
          }
        : undefined;

    const assistantMessage: RelayChatMessage = {
      id: `msg-${Date.now()}-a`,
      role: 'assistant',
      content: cleanReply,
      ...(resolvedDraft ? { draft: resolvedDraft } : {}),
    };

    setThreads((prev) =>
      prev.map((t) =>
        t.id === activeThread.id
          ? {
              ...t,
              messages: [...updatedMessages, assistantMessage],
            }
          : t,
      ),
    );
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void sendMessage(promptInput);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="sc-page-title">Relay AI</h2>
          <p className="sc-page-subtitle">
            Assistant for {roleLabel.toLowerCase()} workflows. Supports images,
            videos, PDFs, and text files.
          </p>
        </div>

        <Button variant="secondary" size="sm" onClick={handleNewThread}>
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          New Session
        </Button>
      </div>

      <div className="sc-surface grid grid-cols-1 overflow-hidden lg:grid-cols-12">
        {/* Sessions Rail */}
        <div className="border-b border-zinc-200/80 lg:col-span-4 lg:border-r lg:border-b-0 dark:border-white/[0.07]">
          <div className="flex items-center justify-between border-b border-zinc-200/80 px-4 py-2.5 dark:border-white/[0.07]">
            <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              Sessions
            </span>
            <span className="font-mono text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500">
              {threads.length}
            </span>
          </div>

          <ul className="divide-y divide-zinc-100 dark:divide-white/[0.05]">
            {threads.map((thread) => {
              const isSelected = thread.id === activeThread?.id;
              return (
                <li
                  key={thread.id}
                  className={cn(
                    'group flex items-center justify-between gap-2 px-4 py-2 text-xs transition-colors',
                    isSelected
                      ? 'bg-zinc-100/90 dark:bg-white/[0.06]'
                      : 'hover:bg-zinc-50 dark:hover:bg-white/[0.03]',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setActiveThreadId(thread.id)}
                    className="min-w-0 flex-1 cursor-pointer truncate text-left font-medium text-zinc-800 dark:text-[#FAFAFA]"
                  >
                    {thread.title}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteThread(thread.id)}
                    aria-label="Delete session"
                    className="sc-hover-actions inline-flex min-h-8 min-w-8 cursor-pointer items-center justify-center rounded-md p-1 text-zinc-400 hover:bg-rose-500/10 hover:text-rose-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Prompt Workspace (supports drag-and-drop) */}
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={cn(
            'relative flex min-h-[480px] flex-col justify-between transition-colors lg:col-span-8',
            isDragging && 'bg-emerald-500/5',
          )}
        >
          {isDragging && (
            <div className="pointer-events-none absolute inset-2 z-20 flex items-center justify-center rounded-xl border border-dashed border-emerald-500 bg-white/90 text-xs font-medium text-emerald-600 backdrop-blur-xs dark:bg-[#111113]/90 dark:text-emerald-400">
              Drop images, videos, PDFs, or files to attach
            </div>
          )}

          <div className="flex items-center justify-between border-b border-zinc-200/80 px-4 py-2.5 dark:border-white/[0.07]">
            <div className="flex items-center gap-2.5">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-200/85 bg-zinc-50 text-zinc-700 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-[#FAFAFA]">
                <Bot className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
              </div>
              <div>
                <div className="sc-section-title">Relay AI</div>
                <p className="text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                  {roleLabel} workspace
                </p>
              </div>
            </div>
          </div>

          <div className="max-h-[400px] flex-1 space-y-3 overflow-y-auto p-4">
            {activeThread && activeThread.messages.length === 0 ? (
              <div className="space-y-2.5">
                <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                  Suggested prompts
                </div>
                <div className="divide-y divide-zinc-200/80 overflow-hidden rounded-xl border border-zinc-200/85 dark:divide-white/[0.06] dark:border-white/[0.08]">
                  {prompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendMessage(prompt, [])}
                      className="block w-full cursor-pointer bg-zinc-50/50 px-3.5 py-2.5 text-left text-xs text-zinc-700 transition-colors hover:bg-zinc-100 dark:bg-[#09090B]/70 dark:text-[#A1A1AA] dark:hover:bg-white/[0.05] dark:hover:text-[#FAFAFA]"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {activeThread?.messages.map((msg, idx) => (
                  <motion.div
                    key={`${idx}-${msg.role}`}
                    initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
                    animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
                    transition={FAST_TRANSITION}
                    className={cn(
                      'rounded-xl border px-4 py-3 text-xs leading-relaxed',
                      msg.role === 'user'
                        ? 'ml-6 border-zinc-200/90 bg-zinc-50/90 text-zinc-900 sm:ml-10 dark:border-white/[0.09] dark:bg-[#18181B] dark:text-[#FAFAFA]'
                        : 'mr-4 border-zinc-200/80 bg-white text-zinc-800 sm:mr-10 dark:border-white/[0.07] dark:bg-[#09090B]/85 dark:text-[#FAFAFA]',
                    )}
                  >
                    <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                      <span
                        aria-hidden="true"
                        className={cn(
                          'h-1.5 w-1.5 rounded-full',
                          msg.role === 'assistant' ? 'bg-emerald-500' : 'bg-zinc-400 dark:bg-zinc-600',
                        )}
                      />
                      <span>{msg.role === 'user' ? roleLabel : 'Relay AI'}</span>
                    </div>

                    {msg.attachments && msg.attachments.length > 0 && (
                      <div className="mb-2 flex flex-wrap gap-2">
                        {msg.attachments.map((att) => (
                          <div
                            key={att.id}
                            className="overflow-hidden rounded-md border border-zinc-200 bg-white dark:border-[#27272A] dark:bg-[#111113]"
                          >
                            {att.category === 'image' && att.previewUrl ? (
                              <div className="space-y-1 p-1">
                                <img
                                  src={att.previewUrl}
                                  alt={att.name}
                                  className="max-h-36 max-w-52 rounded-sm object-cover"
                                />
                                <div className="truncate px-1 font-mono text-[10px] text-zinc-500 dark:text-[#A1A1AA]">
                                  {att.name}
                                </div>
                              </div>
                            ) : att.category === 'video' && att.previewUrl ? (
                              <div className="space-y-1 p-1">
                                <video
                                  src={att.previewUrl}
                                  controls
                                  className="max-h-36 max-w-56 rounded-sm"
                                />
                                <div className="truncate px-1 font-mono text-[10px] text-zinc-500 dark:text-[#A1A1AA]">
                                  {att.name}
                                </div>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5 px-2.5 py-1.5 font-mono text-[11px] text-zinc-700 dark:text-[#FAFAFA]">
                                <AttachmentIcon category={att.category} />
                                <span className="max-w-44 truncate">{att.name}</span>
                                <span className="text-zinc-400 dark:text-zinc-500">
                                  {formatFileSize(att.sizeBytes)}
                                </span>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {msg.role === 'assistant' ? (
                      <>
                        <RelayMessageContent
                          content={msg.content}
                          disabled={isSending}
                          onSelectSuggestion={(prompt) => void sendMessage(prompt, [])}
                        />
                        {msg.draft && activeThread && (
                          <RelayDraftCard
                            draft={msg.draft}
                            onUpdateDraft={(updated) =>
                              handleUpdateDraft(activeThread.id, updated)
                            }
                            onConfirmSubmit={(draft) =>
                              handleConfirmDraft(activeThread.id, draft)
                            }
                          />
                        )}
                      </>
                    ) : (
                      (msg.displayContent ?? msg.content) && (
                        <div className="whitespace-pre-wrap">
                          {renderUserPromptWithTokens(
                            msg.displayContent ?? msg.content,
                          )}
                        </div>
                      )
                    )}
                  </motion.div>
                ))}

                {isSending && (
                  <div className="mr-6 flex items-center gap-2.5 rounded-xl border border-zinc-200/80 bg-white px-4 py-3 text-xs text-zinc-500 sm:mr-10 dark:border-white/[0.07] dark:bg-[#09090B]/85 dark:text-[#A1A1AA]">
                    <span
                      aria-hidden="true"
                      className={cn(
                        'h-2 w-2 rounded-full bg-emerald-500',
                        !prefersReducedMotion && 'animate-pulse',
                      )}
                    />
                    <span>Relay AI is composing…</span>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>
            )}
          </div>

          <div className="relative border-t border-zinc-200/80 p-3.5 dark:border-white/[0.07]">
            <AnimatePresence>
              {paletteMode && (
                <RelayCommandPalette
                  mode={paletteMode}
                  activeIndex={paletteIndex}
                  onHighlight={setPaletteIndex}
                  onSelectSlash={handleSelectSlash}
                  onSelectMention={handleSelectMention}
                />
              )}
            </AnimatePresence>

            <AnimatePresence>
              {errorMessage && (
                <motion.p
                  role="alert"
                  variants={feedbackVariants}
                  initial="hidden"
                  animate="visible"
                  exit="exit"
                  className="mb-2 overflow-hidden rounded-md border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                >
                  {errorMessage}
                </motion.p>
              )}
            </AnimatePresence>

            {/* Dynamic Role Quick-Action Chips */}
            <div
              className="mb-2 flex flex-wrap items-center gap-1.5"
              aria-label="Role quick actions"
            >
              {roleChips.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  disabled={isSending}
                  onClick={() => handleRoleChipClick(chip)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-zinc-200 bg-zinc-50 px-2 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-100 disabled:pointer-events-none disabled:opacity-50 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:border-zinc-600 dark:hover:text-[#FAFAFA]"
                >
                  <RoleChipIcon icon={chip.icon} />
                  <span>{chip.label}</span>
                </button>
              ))}
            </div>

            {/* Staged Attachment Chips */}
            {pendingAttachments.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-1.5">
                {pendingAttachments.map((att) => (
                  <div
                    key={att.id}
                    className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 bg-zinc-50 px-2 py-1 text-xs dark:border-[#27272A] dark:bg-[#18181B]"
                  >
                    {att.category === 'image' && att.previewUrl ? (
                      <img
                        src={att.previewUrl}
                        alt={att.name}
                        className="h-4 w-4 rounded-sm object-cover"
                      />
                    ) : (
                      <span className="text-zinc-500 dark:text-[#A1A1AA]">
                        <AttachmentIcon category={att.category} />
                      </span>
                    )}
                    <span className="max-w-36 truncate font-mono text-[11px] text-zinc-800 dark:text-[#FAFAFA]">
                      {att.name}
                    </span>
                    <span className="font-mono text-[10px] text-zinc-400">
                      {formatFileSize(att.sizeBytes)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveAttachment(att.id)}
                      aria-label={`Remove ${att.name}`}
                      className="cursor-pointer rounded p-0.5 text-zinc-400 hover:text-zinc-900 dark:hover:text-[#FAFAFA]"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handleSubmit} className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/*,video/*,audio/*,application/pdf,.txt,.md,.csv,.json,.xml,.html,.js,.ts,.tsx,.py,.sql,.log,.yaml,.yml,.rtf"
                onChange={(e) => {
                  if (e.target.files) {
                    void handleFilesSelected(e.target.files);
                  }
                  e.target.value = '';
                }}
                className="hidden"
              />

              <Tooltip
                content={
                  isGuestMode
                    ? GUEST_READONLY_NOTICE
                    : 'Attach images, videos, PDFs, or files (max 100 MB)'
                }
                side="top"
              >
                <button
                  type="button"
                  disabled={isGuestMode || isSending}
                  onClick={() => fileInputRef.current?.click()}
                  aria-label="Attach files"
                  className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-zinc-200/90 bg-white text-zinc-600 transition-colors hover:bg-zinc-50 hover:text-zinc-900 disabled:cursor-not-allowed disabled:opacity-45 dark:border-white/[0.09] dark:bg-[#09090B] dark:text-[#A1A1AA] dark:hover:bg-white/[0.06] dark:hover:text-[#FAFAFA]"
                >
                  <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </Tooltip>

              <input
                ref={promptInputRef}
                type="text"
                value={promptInput}
                onChange={(e) => {
                  setPromptInput(e.target.value);
                  setCaretPos(e.target.selectionStart ?? e.target.value.length);
                  setDismissedTriggerKey(null);
                }}
                onClick={(e) => {
                  setCaretPos(e.currentTarget.selectionStart ?? promptInput.length);
                }}
                onKeyUp={(e) => {
                  if (
                    e.key !== 'ArrowDown' &&
                    e.key !== 'ArrowUp' &&
                    e.key !== 'Enter' &&
                    e.key !== 'Tab' &&
                    e.key !== 'Escape'
                  ) {
                    setCaretPos(e.currentTarget.selectionStart ?? promptInput.length);
                  }
                }}
                onKeyDown={handleInputKeyDown}
                onPaste={handlePaste}
                aria-expanded={Boolean(paletteMode)}
                placeholder={
                  isAuthenticated
                    ? `Type / for commands, @ for context, or attach files (${roleLabel})`
                    : 'Sign in to chat with Relay AI...'
                }
                aria-label="Relay AI prompt input"
                className="sc-input flex-1"
              />
              <Button
                type="submit"
                isLoading={isSending}
                loadingText="Sending"
                disabled={!promptInput.trim() && pendingAttachments.length === 0}
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Send</span>
              </Button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
