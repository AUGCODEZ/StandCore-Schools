import type { UserRole } from '../types/database';

export type RelayDraftKind = 'report' | 'notice' | 'poll' | 'summary';
export type RelayDraftPriority = 'Low' | 'Medium' | 'High' | 'Urgent';
export type RelayDraftPrivacy =
  | 'Anonymous'
  | 'Private (Named)'
  | 'Staff Only'
  | 'Class Audience'
  | 'School-Wide';

export type RelayRoleChipIcon =
  | 'eye-off'
  | 'shield-check'
  | 'megaphone'
  | 'bar-chart'
  | 'file-text'
  | 'at-sign';

export interface RelaySlashCommand {
  command: `/${string}`;
  label: string;
  description: string;
  draftKind: RelayDraftKind;
  hint: string;
  template: string;
}

export interface RelayMentionItem {
  id: string;
  tag: `@${string}`;
  label: string;
  description: string;
  kind: 'grievance' | 'channel';
  badge: string;
}

export interface RelaySessionTicket {
  code: string;
  title: string;
  category: string;
  priority: RelayDraftPriority;
  privacyMode: RelayDraftPrivacy;
  status: 'Submitted' | 'Draft';
}

export interface RelayRoleChip {
  id: string;
  label: string;
  prompt: string;
  mode: 'prefill' | 'send';
  icon: RelayRoleChipIcon;
}

export interface RelayDraftData {
  id: string;
  kind: RelayDraftKind;
  title: string;
  summary: string;
  category: string;
  priority: RelayDraftPriority;
  privacyMode: RelayDraftPrivacy;
  mentions: string[];
  slashCommand?: string;
  status: 'draft' | 'submitted';
  trackingCode?: string;
  submittedAt?: string;
}

export type ActiveComposerTrigger =
  | { type: 'slash'; query: string; startIndex: number; endIndex: number }
  | { type: 'mention'; query: string; startIndex: number; endIndex: number }
  | null;

export const RELAY_DRAFT_CATEGORIES = [
  'Academic',
  'Facilities',
  'Safety & Conduct',
  'Operations',
  'Student Life',
  'IT & Access',
] as const;

export const RELAY_DRAFT_PRIORITIES: readonly RelayDraftPriority[] = [
  'Low',
  'Medium',
  'High',
  'Urgent',
];

export const RELAY_DRAFT_PRIVACY_MODES: readonly RelayDraftPrivacy[] = [
  'Anonymous',
  'Private (Named)',
  'Staff Only',
  'Class Audience',
  'School-Wide',
];

export const RELAY_SLASH_COMMANDS: readonly RelaySlashCommand[] = [
  {
    command: '/report',
    label: 'Grievance Report',
    description: 'Structure a private or anonymous grievance ticket for triage.',
    draftKind: 'report',
    hint: 'Ticket',
    template: '/report [Anonymous] ',
  },
  {
    command: '/notice',
    label: 'Class / School Notice',
    description: 'Draft an official announcement with audience and priority metadata.',
    draftKind: 'notice',
    hint: 'Bulletin',
    template: '/notice ',
  },
  {
    command: '/poll',
    label: 'Quick Poll',
    description: 'Generate structured survey questions with selectable answer chips.',
    draftKind: 'poll',
    hint: 'Survey',
    template: '/poll ',
  },
  {
    command: '/summarize',
    label: 'Summarize Context',
    description: 'Condense an attached file, bulletin, or @SC-XXXX ticket thread.',
    draftKind: 'summary',
    hint: 'Brief',
    template: '/summarize ',
  },
];

const REFERENCE_GRIEVANCE_MENTIONS: readonly RelayMentionItem[] = [
  {
    id: 'ref-sc-2041',
    tag: '@SC-2041',
    label: 'Study Hall Connectivity',
    description: 'Grievance context · Academic / IT',
    kind: 'grievance',
    badge: 'SC-2041',
  },
  {
    id: 'ref-sc-2048',
    tag: '@SC-2048',
    label: 'Library Extended Hours',
    description: 'Grievance context · Student Life',
    kind: 'grievance',
    badge: 'SC-2048',
  },
];

const ANNOUNCEMENTS_MENTION: RelayMentionItem = {
  id: 'channel-announcements',
  tag: '@announcements',
  label: 'School Announcements',
  description: 'Include active campus bulletins and notices as context',
  kind: 'channel',
  badge: 'Channel',
};

/**
 * Detects an active `/` command or `@` context mention immediately before the caret.
 */
export function detectTriggerAtCursor(
  value: string,
  caretIndex?: number | null,
): ActiveComposerTrigger {
  const cursor =
    typeof caretIndex === 'number' && caretIndex >= 0
      ? Math.min(caretIndex, value.length)
      : value.length;
  const beforeCursor = value.slice(0, cursor);

  const slashMatch = beforeCursor.match(/(?:^|\s)(\/[a-z-]*)$/i);
  if (slashMatch) {
    const token = slashMatch[1];
    return {
      type: 'slash',
      query: token.slice(1).toLowerCase(),
      startIndex: cursor - token.length,
      endIndex: cursor,
    };
  }

  const mentionMatch = beforeCursor.match(/(?:^|\s)(@[a-z0-9_-]*)$/i);
  if (mentionMatch) {
    const token = mentionMatch[1];
    return {
      type: 'mention',
      query: token.slice(1).toLowerCase(),
      startIndex: cursor - token.length,
      endIndex: cursor,
    };
  }

  return null;
}

/**
 * Replaces the active `/` or `@` token in the prompt with the chosen command or mention.
 */
export function applyTriggerInsertion(
  value: string,
  trigger: Exclude<ActiveComposerTrigger, null>,
  replacement: string,
): { nextValue: string; nextCursor: number } {
  const normalized = replacement.endsWith(' ') ? replacement : `${replacement} `;
  const prefix = value.slice(0, trigger.startIndex);
  const suffix = value.slice(trigger.endIndex).replace(/^\s+/, '');
  const nextValue = suffix ? `${prefix}${normalized}${suffix}` : `${prefix}${normalized}`;
  const nextCursor = prefix.length + normalized.length;
  return { nextValue, nextCursor };
}

/**
 * Filters slash commands matching the typed query prefix.
 */
export function filterSlashCommands(query: string): RelaySlashCommand[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...RELAY_SLASH_COMMANDS];
  return RELAY_SLASH_COMMANDS.filter(
    (item) =>
      item.command.slice(1).toLowerCase().includes(q) ||
      item.label.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q),
  );
}

/**
 * Builds role-scoped context mentions (`@announcements` and `@SC-...` grievance IDs).
 */
export function getMentionCandidates(params: {
  query: string;
  activeRole: UserRole;
  canAccessGrievances: boolean;
  sessionTickets?: readonly RelaySessionTicket[];
}): RelayMentionItem[] {
  const { query, activeRole, canAccessGrievances, sessionTickets = [] } = params;
  const q = query.trim().toLowerCase();
  const allowsGrievances =
    activeRole === 'student' ||
    (activeRole !== 'teacher' && activeRole !== 'super_admin' && canAccessGrievances);

  const items: RelayMentionItem[] = [ANNOUNCEMENTS_MENTION];

  if (allowsGrievances) {
    const seenTags = new Set<string>();

    for (const ticket of sessionTickets) {
      const tag = `@${ticket.code}` as `@${string}`;
      if (!seenTags.has(tag.toLowerCase())) {
        seenTags.add(tag.toLowerCase());
        items.push({
          id: `session-${ticket.code}`,
          tag,
          label: ticket.title,
          description: `Session ticket · ${ticket.category} (${ticket.priority})`,
          kind: 'grievance',
          badge: ticket.code,
        });
      }
    }

    for (const ref of REFERENCE_GRIEVANCE_MENTIONS) {
      if (!seenTags.has(ref.tag.toLowerCase())) {
        seenTags.add(ref.tag.toLowerCase());
        items.push(ref);
      }
    }

    if (/^sc-[a-z0-9-]+$/i.test(q)) {
      const upperCode = q.toUpperCase();
      const customTag = `@${upperCode}` as `@${string}`;
      if (!seenTags.has(customTag.toLowerCase())) {
        items.splice(1, 0, {
          id: `custom-${upperCode}`,
          tag: customTag,
          label: `Tag Grievance ${upperCode}`,
          description: 'Attach custom grievance ID as prompt context',
          kind: 'grievance',
          badge: upperCode,
        });
      }
    }
  }

  if (!q) return items;
  return items.filter(
    (item) =>
      item.tag.toLowerCase().includes(`@${q}`) ||
      item.label.toLowerCase().includes(q) ||
      item.badge.toLowerCase().includes(q),
  );
}

/**
 * Returns dynamic quick-action chips shown directly above the composer bar for each role.
 */
export function getRoleQuickChips(
  role: UserRole,
  canAccessGrievances: boolean,
): RelayRoleChip[] {
  switch (role) {
    case 'student':
      return [
        {
          id: 'student-anon-report',
          label: 'Report Anonymously',
          prompt: '/report [Anonymous] ',
          mode: 'prefill',
          icon: 'eye-off',
        },
        {
          id: 'student-ticket-status',
          label: 'Check Ticket Status',
          prompt: 'Check status and next review steps for @SC-2041',
          mode: 'send',
          icon: 'shield-check',
        },
        {
          id: 'student-notices',
          label: 'Summarize Notices',
          prompt: '/summarize @announcements Key dates and student action items',
          mode: 'send',
          icon: 'megaphone',
        },
      ];
    case 'teacher':
      return [
        {
          id: 'teacher-quick-poll',
          label: 'Create Quick Poll',
          prompt: '/poll ',
          mode: 'prefill',
          icon: 'bar-chart',
        },
        {
          id: 'teacher-class-notice',
          label: 'Draft Class Notice',
          prompt: '/notice [Class Audience] ',
          mode: 'prefill',
          icon: 'megaphone',
        },
        {
          id: 'teacher-summarize',
          label: 'Summarize Material',
          prompt: '/summarize ',
          mode: 'prefill',
          icon: 'file-text',
        },
      ];
    case 'administrator': {
      const chips: RelayRoleChip[] = [
        {
          id: 'admin-school-notice',
          label: 'Draft School Notice',
          prompt: '/notice [School-Wide] ',
          mode: 'prefill',
          icon: 'megaphone',
        },
        {
          id: 'admin-quick-poll',
          label: 'Create Quick Poll',
          prompt: '/poll ',
          mode: 'prefill',
          icon: 'bar-chart',
        },
      ];
      if (canAccessGrievances) {
        chips.push({
          id: 'admin-triage-ticket',
          label: 'Triage Ticket',
          prompt: '/summarize @SC-2041 Prepare triage summary and recommended routing',
          mode: 'send',
          icon: 'shield-check',
        });
      } else {
        chips.push({
          id: 'admin-summarize',
          label: 'Summarize Brief',
          prompt: '/summarize @announcements Operational action checklist',
          mode: 'send',
          icon: 'file-text',
        });
      }
      return chips;
    }
    case 'principal':
      return [
        {
          id: 'principal-notice',
          label: 'Draft School Notice',
          prompt: '/notice [School-Wide] ',
          mode: 'prefill',
          icon: 'megaphone',
        },
        {
          id: 'principal-poll',
          label: 'Create Quick Poll',
          prompt: '/poll ',
          mode: 'prefill',
          icon: 'bar-chart',
        },
        {
          id: 'principal-digest',
          label: 'Executive Digest',
          prompt: '/summarize @announcements Executive overview for leadership review',
          mode: 'send',
          icon: 'file-text',
        },
      ];
    case 'counsellor':
      return [
        {
          id: 'counsellor-note',
          label: 'Draft Support Note',
          prompt: '/report [Staff Only] ',
          mode: 'prefill',
          icon: 'shield-check',
        },
        {
          id: 'counsellor-case',
          label: 'Review Case Context',
          prompt: canAccessGrievances
            ? '/summarize @SC-2041 Confidentiality-safe case review outline'
            : '/summarize Support session preparation checklist',
          mode: 'send',
          icon: 'at-sign',
        },
        {
          id: 'counsellor-summary',
          label: 'Summarize Intake',
          prompt: '/summarize ',
          mode: 'prefill',
          icon: 'file-text',
        },
      ];
    case 'super_admin':
    default:
      return [
        {
          id: 'super-notice',
          label: 'Draft Platform Notice',
          prompt: '/notice [School-Wide] ',
          mode: 'prefill',
          icon: 'megaphone',
        },
        {
          id: 'super-poll',
          label: 'Create Admin Poll',
          prompt: '/poll ',
          mode: 'prefill',
          icon: 'bar-chart',
        },
        {
          id: 'super-summary',
          label: 'Summarize Policy',
          prompt: '/summarize ',
          mode: 'prefill',
          icon: 'file-text',
        },
      ];
  }
}

export function extractPromptMentions(text: string): string[] {
  const matches = text.match(/@(?:announcements|SC-[a-z0-9-]+)\b/gi) ?? [];
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const m of matches) {
    const canonical =
      m.toLowerCase() === '@announcements'
        ? '@announcements'
        : `@${m.slice(1).toUpperCase()}`;
    if (!seen.has(canonical)) {
      seen.add(canonical);
      normalized.push(canonical);
    }
  }
  return normalized;
}

function inferCategory(text: string, kind: RelayDraftKind): string {
  const lower = text.toLowerCase();
  if (/(wifi|wi-fi|internet|portal|login|password|laptop|projector|audio|computer|server)/.test(lower)) {
    return 'IT & Access';
  }
  if (/(bully|harass|unsafe|safety|threat|injury|fight|counsell|wellbeing|mental|emergency)/.test(lower)) {
    return 'Safety & Conduct';
  }
  if (/(room|lab|toilet|washroom|ac|heat|ventilation|roof|desk|chair|cafeteria|canteen|bus|transport|building|broken|leak)/.test(lower)) {
    return 'Facilities';
  }
  if (/(exam|homework|syllabus|grade|class|assignment|lecture|curriculum|study|teacher|project|schedule)/.test(lower)) {
    return 'Academic';
  }
  if (/(club|event|library|sports|trip|festival|student)/.test(lower)) {
    return 'Student Life';
  }
  return kind === 'notice' ? 'Operations' : 'Academic';
}

function inferPriority(text: string, kind: RelayDraftKind): RelayDraftPriority {
  const lower = text.toLowerCase();
  if (/(urgent|immediately|emergency|unsafe|harass|threat|bully|injury|hazard|critical)/.test(lower)) {
    return 'Urgent';
  }
  if (/(high priority|broken|down|outage|blocked|deadline|tomorrow|exam|cannot access|failed)/.test(lower)) {
    return 'High';
  }
  if (kind === 'poll' || kind === 'summary' || /(low priority|minor|suggestion|whenever|fyi)/.test(lower)) {
    return 'Low';
  }
  return 'Medium';
}

function inferPrivacyMode(
  text: string,
  kind: RelayDraftKind,
  role: UserRole,
): RelayDraftPrivacy {
  const lower = text.toLowerCase();
  if (/(anonymous|anonymously|hide identity|without my name)/.test(lower)) {
    return 'Anonymous';
  }
  if (/(staff only|staff-only|confidential note|faculty only)/.test(lower)) {
    return 'Staff Only';
  }
  if (/(class audience|class-only|my class|class notice|students in)/.test(lower)) {
    return 'Class Audience';
  }
  if (/(school-wide|all-school|all school|campus-wide|everyone)/.test(lower)) {
    return 'School-Wide';
  }
  if (kind === 'report') {
    return role === 'counsellor' ? 'Staff Only' : 'Private (Named)';
  }
  if (kind === 'notice' || kind === 'poll') {
    return role === 'teacher' ? 'Class Audience' : 'School-Wide';
  }
  return role === 'student' ? 'Private (Named)' : 'Staff Only';
}

function buildConciseTitle(cleanText: string, kind: RelayDraftKind): string {
  const stripped = cleanText
    .replace(/^\/(?:report|notice|poll|summarize)\s*/i, '')
    .replace(/\[(Anonymous|Class Audience|School-Wide|Staff Only|Private)\]\s*/gi, '')
    .trim();

  if (!stripped) {
    switch (kind) {
      case 'report':
        return 'Grievance Submission Draft';
      case 'notice':
        return 'Official Notice Draft';
      case 'poll':
        return 'School Poll Draft';
      case 'summary':
        return 'Context Summary Brief';
    }
  }

  const firstSentence = stripped.split(/[.!?\n]/)[0]?.trim() || stripped;
  return firstSentence.length > 64
    ? `${firstSentence.slice(0, 61).trimEnd()}...`
    : firstSentence;
}

/**
 * Detects whether a submitted prompt represents an actionable draft (slash command,
 * mention action, report, notice, poll, or summary) and computes structured metadata.
 */
export function analyzePromptForDraft(params: {
  prompt: string;
  role: UserRole;
  attachmentCount?: number;
}): RelayDraftData | null {
  const trimmed = params.prompt.trim();
  if (!trimmed && (params.attachmentCount ?? 0) === 0) {
    return null;
  }

  const lower = trimmed.toLowerCase();
  const slashMatch = trimmed.match(/^\/(report|notice|poll|summarize)\b/i);
  const slashCommand = slashMatch ? `/${slashMatch[1].toLowerCase()}` : undefined;

  let kind: RelayDraftKind | null = null;
  if (slashCommand === '/report') kind = 'report';
  else if (slashCommand === '/notice') kind = 'notice';
  else if (slashCommand === '/poll') kind = 'poll';
  else if (slashCommand === '/summarize') kind = 'summary';
  else if (
    /(grievance|complaint|report\b|anonymous|incident|broken|harass|unsafe|ticket|@sc-)/.test(
      lower,
    )
  ) {
    kind = 'report';
  } else if (/(poll|survey|vote|questionnaire)/.test(lower)) {
    kind = 'poll';
  } else if (/(notice|announcement|bulletin|memo|remind)/.test(lower)) {
    kind = 'notice';
  } else if (/(summarize|summary|digest|triage|@announcements)/.test(lower) || (params.attachmentCount ?? 0) > 0) {
    kind = 'summary';
  }

  if (!kind) {
    return null;
  }

  const mentions = extractPromptMentions(trimmed);
  const cleanSummary = trimmed
    .replace(/^\/(?:report|notice|poll|summarize)\s*/i, '')
    .replace(/\[(Anonymous|Class Audience|School-Wide|Staff Only|Private)\]\s*/gi, '')
    .trim();

  return {
    id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    kind,
    title: buildConciseTitle(trimmed, kind),
    summary:
      cleanSummary ||
      (params.attachmentCount
        ? `Generated from ${params.attachmentCount} attached file(s).`
        : 'Structured draft generated from prompt.'),
    category: inferCategory(trimmed, kind),
    priority: inferPriority(trimmed, kind),
    privacyMode: inferPrivacyMode(trimmed, kind, params.role),
    mentions,
    slashCommand,
    status: 'draft',
  };
}

/**
 * Strips any `[RELAY_DRAFT]...[/RELAY_DRAFT]` metadata envelope returned by Gemini
 * and parses overrides if valid.
 */
export function extractStructuredDraftFromReply(reply: string): {
  cleanReply: string;
  draftOverride: Partial<RelayDraftData> | null;
} {
  const match = reply.match(/\[RELAY_DRAFT\]\s*([\s\S]*?)\s*\[\/RELAY_DRAFT\]/i);
  if (!match) {
    return { cleanReply: reply.trim(), draftOverride: null };
  }

  const cleanReply = reply.replace(match[0], '').trim();
  try {
    const parsed = JSON.parse(match[1]) as Record<string, unknown>;
    const override: Partial<RelayDraftData> = {};
    if (
      parsed.kind === 'report' ||
      parsed.kind === 'notice' ||
      parsed.kind === 'poll' ||
      parsed.kind === 'summary'
    ) {
      override.kind = parsed.kind;
    }
    if (typeof parsed.title === 'string' && parsed.title.trim()) {
      override.title = parsed.title.trim().slice(0, 80);
    }
    if (typeof parsed.category === 'string' && parsed.category.trim()) {
      override.category = parsed.category.trim().slice(0, 40);
    }
    if (
      parsed.priority === 'Low' ||
      parsed.priority === 'Medium' ||
      parsed.priority === 'High' ||
      parsed.priority === 'Urgent'
    ) {
      override.priority = parsed.priority;
    }
    if (
      parsed.privacyMode === 'Anonymous' ||
      parsed.privacyMode === 'Private (Named)' ||
      parsed.privacyMode === 'Staff Only' ||
      parsed.privacyMode === 'Class Audience' ||
      parsed.privacyMode === 'School-Wide'
    ) {
      override.privacyMode = parsed.privacyMode;
    }
    if (typeof parsed.summary === 'string' && parsed.summary.trim()) {
      override.summary = parsed.summary.trim().slice(0, 280);
    }
    return { cleanReply, draftOverride: override };
  } catch {
    return { cleanReply, draftOverride: null };
  }
}

export function generateTrackingCode(kind: RelayDraftKind): string {
  const digits = Math.floor(1000 + Math.random() * 9000);
  switch (kind) {
    case 'report':
      return `SC-${digits}`;
    case 'notice':
      return `NTC-${digits}`;
    case 'poll':
      return `POL-${digits}`;
    case 'summary':
      return `SUM-${digits}`;
  }
}

/**
 * Formats attached `@mentions` into lightweight non-PII context notes for the AI backend.
 */
export function buildMentionContextBlock(
  promptText: string,
  sessionTickets: readonly RelaySessionTicket[],
): string {
  const mentions = extractPromptMentions(promptText);
  if (mentions.length === 0) return promptText;

  const notes: string[] = [];
  for (const mention of mentions) {
    if (mention === '@announcements') {
      notes.push(
        '@announcements context: School Announcements module feed (Academic, Operations, Student Life bulletins).',
      );
      continue;
    }

    const code = mention.slice(1).toUpperCase();
    const sessionMatch = sessionTickets.find(
      (t) => t.code.toUpperCase() === code,
    );
    if (sessionMatch) {
      notes.push(
        `${mention} context (session ticket): "${sessionMatch.title}", Category=${sessionMatch.category}, Priority=${sessionMatch.priority}, Privacy=${sessionMatch.privacyMode}, Status=${sessionMatch.status}.`,
      );
    } else {
      notes.push(
        `${mention} context: Referenced grievance tracking code ${code}. Do not fabricate confidential personal details if full database record is unavailable.`,
      );
    }
  }

  return `${promptText}\n\n[Attached Mention Context]\n${notes.join('\n')}`;
}
