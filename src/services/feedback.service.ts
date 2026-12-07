import type {
  FeedbackAttachment,
  FeedbackCategory,
  FeedbackFeedItem,
  FeedbackPriority,
  FeedbackStatus,
  UserRole,
} from '../types/database';
import { fail, ok, requireSupabaseClient, type ServiceResult } from './base';

export const FEEDBACK_ATTACHMENT_BUCKET = 'feedback-attachments';
export const MAX_FEEDBACK_SCREENSHOT_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_SCREENSHOT_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
]);

export interface FeedbackCategoryOption {
  value: FeedbackCategory;
  label: string;
  description: string;
  isPublicBoard: boolean;
}

export const FEEDBACK_CATEGORIES: readonly FeedbackCategoryOption[] = [
  {
    value: 'bug_report',
    label: 'Bug Report',
    description: 'Private to you and StandCore Team by default.',
    isPublicBoard: false,
  },
  {
    value: 'feature_request',
    label: 'Feature Request',
    description: 'Shared on the central roadmap for platform upvoting.',
    isPublicBoard: true,
  },
  {
    value: 'ui_improvement',
    label: 'UI Improvement',
    description: 'Shared on the central board for usability upvoting.',
    isPublicBoard: true,
  },
  {
    value: 'general_feedback',
    label: 'General Feedback',
    description: 'Private product notes visible to you and StandCore Team.',
    isPublicBoard: false,
  },
];

export const FEEDBACK_STATUS_OPTIONS: ReadonlyArray<{
  value: FeedbackStatus;
  label: string;
  badgeVariant: 'neutral' | 'amber' | 'emerald' | 'rose';
}> = [
  { value: 'open', label: 'Open', badgeVariant: 'neutral' },
  { value: 'under_review', label: 'Under Review', badgeVariant: 'amber' },
  { value: 'planned', label: 'Planned', badgeVariant: 'neutral' },
  { value: 'in_progress', label: 'In Progress', badgeVariant: 'amber' },
  { value: 'resolved', label: 'Resolved', badgeVariant: 'emerald' },
];

export const FEEDBACK_PRIORITY_OPTIONS: ReadonlyArray<{
  value: FeedbackPriority;
  label: string;
  badgeVariant: 'neutral' | 'amber' | 'emerald' | 'rose';
}> = [
  { value: 'low', label: 'Low', badgeVariant: 'neutral' },
  { value: 'medium', label: 'Medium', badgeVariant: 'neutral' },
  { value: 'high', label: 'High', badgeVariant: 'amber' },
  { value: 'critical', label: 'Critical', badgeVariant: 'rose' },
];

export const VALID_FEEDBACK_CATEGORIES = new Set<FeedbackCategory>(
  FEEDBACK_CATEGORIES.map((c) => c.value),
);

export function isFeedbackPublicCategory(category: FeedbackCategory): boolean {
  return category === 'feature_request' || category === 'ui_improvement';
}

export function getFeedbackCategoryMeta(category: FeedbackCategory) {
  return (
    FEEDBACK_CATEGORIES.find((c) => c.value === category) ?? {
      value: category,
      label: category,
      description: '',
      isPublicBoard: false,
    }
  );
}

export function getFeedbackStatusMeta(status: FeedbackStatus) {
  return (
    FEEDBACK_STATUS_OPTIONS.find((s) => s.value === status) ?? {
      value: status,
      label: status,
      badgeVariant: 'neutral' as const,
    }
  );
}

export function getFeedbackPriorityMeta(priority: FeedbackPriority) {
  return (
    FEEDBACK_PRIORITY_OPTIONS.find((p) => p.value === priority) ?? {
      value: priority,
      label: priority,
      badgeVariant: 'neutral' as const,
    }
  );
}

export interface FeedbackReplyPublic {
  id: string;
  feedback_id: string;
  body: string;
  is_official: boolean;
  created_at: string;
}

export interface FeedbackAttachmentPublic {
  id: string;
  feedback_id: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
  localPreviewUrl?: string;
}

export interface FeedbackRecordBundle {
  item: FeedbackFeedItem;
  replies: FeedbackReplyPublic[];
  attachments: FeedbackAttachmentPublic[];
}

export function validateFeedbackScreenshot(file: {
  name: string;
  type: string;
  size: number;
}): string | null {
  if (file.size <= 0) {
    return `"${file.name}" is empty.`;
  }
  if (file.size > MAX_FEEDBACK_SCREENSHOT_BYTES) {
    return `"${file.name}" exceeds the 5 MB screenshot limit.`;
  }
  const normalizedType = file.type.toLowerCase();
  if (!ALLOWED_SCREENSHOT_MIME_TYPES.has(normalizedType)) {
    return `Only PNG, JPEG, or WebP screenshots are allowed (got "${normalizedType || 'unknown'}").`;
  }
  return null;
}

export function buildFeedbackStoragePath(
  userId: string,
  feedbackId: string,
  fileName: string,
): string {
  const safeExt = fileName
    .toLowerCase()
    .split('.')
    .pop()
    ?.replace(/[^a-z0-9]/g, '');
  const ext = safeExt === 'jpg' || safeExt === 'jpeg' || safeExt === 'webp' ? safeExt : 'png';
  const fileToken =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return `${userId}/${feedbackId}/${fileToken}.${ext}`;
}

function roleDisplayLabel(role: UserRole): string {
  switch (role) {
    case 'student':
      return 'Student';
    case 'teacher':
      return 'Teacher';
    case 'administrator':
      return 'Administrator';
    case 'principal':
      return 'Principal';
    case 'counsellor':
      return 'Counsellor';
    case 'super_admin':
      return 'StandCore Team';
  }
}

// ---------------------------------------------------------------------------
// Empty Session-Only Preview Store (No Fake Feedback or Fake Analytics)
// ---------------------------------------------------------------------------

interface PreviewFeedbackEntry {
  ownerId: string;
  item: FeedbackFeedItem;
  replies: FeedbackReplyPublic[];
  attachments: FeedbackAttachmentPublic[];
  voterIds: Set<string>;
}

let previewFeedbackEntries: PreviewFeedbackEntry[] = [];
let previewFeedbackSeq = 1001;

export function resetPreviewFeedbackStore(): void {
  previewFeedbackEntries = [];
  previewFeedbackSeq = 1001;
}

function toPreviewBundles(params: {
  viewerId: string;
  isSuperAdmin: boolean;
}): FeedbackRecordBundle[] {
  return previewFeedbackEntries
    .filter(
      (entry) =>
        params.isSuperAdmin ||
        entry.ownerId === params.viewerId ||
        isFeedbackPublicCategory(entry.item.category),
    )
    .map((entry) => ({
      item: {
        ...entry.item,
        is_mine: entry.ownerId === params.viewerId,
        has_voted: entry.voterIds.has(params.viewerId),
        school_code:
          params.isSuperAdmin || entry.ownerId === params.viewerId
            ? entry.item.school_code
            : null,
      },
      replies: [...entry.replies],
      attachments: [...entry.attachments],
    }))
    .sort(
      (a, b) =>
        b.item.upvote_count - a.item.upvote_count ||
        b.item.created_at.localeCompare(a.item.created_at),
    );
}

// ---------------------------------------------------------------------------
// Live Supabase Operations
// ---------------------------------------------------------------------------

export async function listFeedbackFeed(params: {
  userId?: string | null;
  role: UserRole;
  isSuperAdmin: boolean;
  usePreviewMode?: boolean;
}): Promise<ServiceResult<FeedbackRecordBundle[]>> {
  if (params.usePreviewMode) {
    const viewerId = params.userId ?? `preview-${params.role}`;
    return ok(
      toPreviewBundles({
        viewerId,
        isSuperAdmin: params.isSuperAdmin,
      }),
    );
  }

  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data: items, error: feedError } = await client.data.rpc(
    'get_app_feedback_feed',
  );

  if (feedError) {
    return fail(feedError.message, feedError.code, feedError.details);
  }

  const rows = items ?? [];
  if (rows.length === 0) {
    return ok([]);
  }

  const ids = rows.map((r) => r.id);

  // Query only non-PII fields from feedback_replies and feedback_attachments.
  const [repliesRes, attachmentsRes] = await Promise.all([
    client.data
      .from('feedback_replies')
      .select('id, feedback_id, body, is_official, created_at')
      .in('feedback_id', ids)
      .order('created_at', { ascending: true }),
    client.data
      .from('feedback_attachments')
      .select('id, feedback_id, storage_path, file_name, mime_type, size_bytes, created_at')
      .in('feedback_id', ids)
      .order('created_at', { ascending: true }),
  ]);

  if (repliesRes.error) {
    return fail(repliesRes.error.message, repliesRes.error.code);
  }
  if (attachmentsRes.error) {
    return fail(attachmentsRes.error.message, attachmentsRes.error.code);
  }

  const repliesList = repliesRes.data ?? [];
  const attachmentsList = attachmentsRes.data ?? [];

  return ok(
    rows.map((item) => ({
      item,
      replies: repliesList.filter((r) => r.feedback_id === item.id),
      attachments: attachmentsList.filter((a) => a.feedback_id === item.id),
    })),
  );
}

export interface SubmitAppFeedbackInput {
  category: FeedbackCategory;
  title: string;
  description: string;
  rating: number | null;
  screenshotFile?: File | null;
  userId?: string | null;
  schoolId?: string | null;
  schoolCode?: string | null;
  role: UserRole;
  usePreviewMode?: boolean;
}

export async function submitAppFeedback(
  input: SubmitAppFeedbackInput,
): Promise<ServiceResult<FeedbackRecordBundle>> {
  const title = input.title.trim();
  const description = input.description.trim();

  if (!VALID_FEEDBACK_CATEGORIES.has(input.category)) {
    return fail('Select a valid feedback category.', 'VALIDATION_ERROR');
  }
  if (title.length < 3 || title.length > 160) {
    return fail('Title must be between 3 and 160 characters.', 'VALIDATION_ERROR');
  }
  if (description.length < 5 || description.length > 4000) {
    return fail(
      'Description must be between 5 and 4000 characters.',
      'VALIDATION_ERROR',
    );
  }
  if (
    input.rating !== null &&
    (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5)
  ) {
    return fail('Rating must be between 1 and 5 stars.', 'VALIDATION_ERROR');
  }

  if (input.screenshotFile) {
    const fileError = validateFeedbackScreenshot(input.screenshotFile);
    if (fileError) {
      return fail(fileError, 'VALIDATION_ERROR');
    }
  }

  const now = new Date().toISOString();
  const feedbackId =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `fb-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  if (input.usePreviewMode) {
    const ownerId = input.userId ?? `preview-${input.role}`;
    const attachments: FeedbackAttachmentPublic[] = [];

    if (input.screenshotFile) {
      const localPreviewUrl =
        typeof URL.createObjectURL === 'function'
          ? URL.createObjectURL(input.screenshotFile)
          : undefined;
      attachments.push({
        id: `preview-att-${Date.now()}`,
        feedback_id: feedbackId,
        storage_path: buildFeedbackStoragePath(
          ownerId,
          feedbackId,
          input.screenshotFile.name,
        ),
        file_name: input.screenshotFile.name,
        mime_type: input.screenshotFile.type.toLowerCase(),
        size_bytes: input.screenshotFile.size,
        created_at: now,
        localPreviewUrl,
      });
    }

    const trackingCode = `FB-${previewFeedbackSeq++}`;

    const bundle: PreviewFeedbackEntry = {
      ownerId,
      item: {
        id: feedbackId,
        tracking_code: trackingCode,
        category: input.category,
        title,
        description,
        rating: input.rating,
        status: 'open',
        priority: 'medium',
        upvote_count: 0,
        submitter_role: roleDisplayLabel(input.role),
        is_mine: true,
        has_voted: false,
        school_code: input.schoolCode ?? null,
        created_at: now,
        updated_at: now,
      },
      replies: [],
      attachments,
      voterIds: new Set<string>(),
    };

    previewFeedbackEntries = [bundle, ...previewFeedbackEntries];

    return ok({
      item: bundle.item,
      replies: [],
      attachments: bundle.attachments,
    });
  }

  const client = requireSupabaseClient();
  if (client.error) return client;

  if (!input.userId) {
    return fail('Sign in with an active account to submit feedback.', 'UNAUTHENTICATED');
  }

  const { data: insertedRow, error: insertError } = await client.data
    .from('app_feedback')
    .insert({
      id: feedbackId,
      user_id: input.userId,
      school_id: input.schoolId ?? null,
      category: input.category,
      title,
      description,
      rating: input.rating,
      status: 'open',
      priority: 'medium',
      upvote_count: 0,
    })
    .select('*')
    .single();

  if (insertError || !insertedRow) {
    return fail(
      insertError?.message ?? 'Unable to submit feedback.',
      insertError?.code,
    );
  }

  const attachments: FeedbackAttachmentPublic[] = [];

  if (input.screenshotFile) {
    const storagePath = buildFeedbackStoragePath(
      input.userId,
      insertedRow.id,
      input.screenshotFile.name,
    );

    const { error: uploadError } = await client.data.storage
      .from(FEEDBACK_ATTACHMENT_BUCKET)
      .upload(storagePath, input.screenshotFile, {
        contentType: input.screenshotFile.type.toLowerCase(),
        upsert: false,
      });

    if (uploadError) {
      return fail(
        `Feedback saved, but screenshot upload failed: ${uploadError.message}`,
        'STORAGE_UPLOAD_FAILED',
      );
    }

    const { data: attRow, error: attError } = await client.data
      .from('feedback_attachments')
      .insert({
        feedback_id: insertedRow.id,
        uploader_id: input.userId,
        storage_path: storagePath,
        file_name: input.screenshotFile.name.slice(0, 160),
        mime_type: input.screenshotFile.type.toLowerCase(),
        size_bytes: input.screenshotFile.size,
      })
      .select('id, feedback_id, storage_path, file_name, mime_type, size_bytes, created_at')
      .single();

    if (attError || !attRow) {
      // Roll back orphaned storage object if metadata insert failed.
      await client.data.storage
        .from(FEEDBACK_ATTACHMENT_BUCKET)
        .remove([storagePath]);
      return fail(
        attError?.message ?? 'Unable to record screenshot metadata.',
        attError?.code,
      );
    }

    attachments.push(attRow as FeedbackAttachment);
  }

  return ok({
    item: {
      id: insertedRow.id,
      tracking_code: insertedRow.tracking_code,
      category: insertedRow.category,
      title: insertedRow.title,
      description: insertedRow.description,
      rating: insertedRow.rating,
      status: insertedRow.status,
      priority: insertedRow.priority,
      upvote_count: insertedRow.upvote_count,
      submitter_role: insertedRow.submitter_role,
      is_mine: true,
      has_voted: false,
      school_code: input.schoolCode ?? null,
      created_at: insertedRow.created_at,
      updated_at: insertedRow.updated_at,
    },
    replies: [],
    attachments,
  });
}

/**
 * Generates a short-lived signed URL for a private feedback screenshot attachment.
 */
export async function getFeedbackAttachmentSignedUrl(params: {
  attachment: FeedbackAttachmentPublic;
  usePreviewMode?: boolean;
}): Promise<ServiceResult<string>> {
  if (params.usePreviewMode) {
    if (params.attachment.localPreviewUrl) {
      return ok(params.attachment.localPreviewUrl);
    }
    return fail('Preview screenshot URL unavailable.', 'PREVIEW_UNAVAILABLE');
  }

  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data.storage
    .from(FEEDBACK_ATTACHMENT_BUCKET)
    .createSignedUrl(params.attachment.storage_path, 300);

  if (error || !data?.signedUrl) {
    return fail(
      error?.message ?? 'Unable to create signed URL for screenshot.',
      'SIGNED_URL_ERROR',
    );
  }

  return ok(data.signedUrl);
}

export async function toggleFeedbackVote(params: {
  feedbackId: string;
  currentlyVoted: boolean;
  userId?: string | null;
  role: UserRole;
  usePreviewMode?: boolean;
}): Promise<ServiceResult<{ hasVoted: boolean; delta: 1 | -1 }>> {
  if (params.usePreviewMode) {
    const voterId = params.userId ?? `preview-${params.role}`;
    const target = previewFeedbackEntries.find(
      (entry) => entry.item.id === params.feedbackId,
    );
    if (!target) {
      return fail('Feedback item not found.', 'NOT_FOUND');
    }

    if (params.currentlyVoted) {
      target.voterIds.delete(voterId);
    } else {
      target.voterIds.add(voterId);
    }
    target.item = {
      ...target.item,
      upvote_count: target.voterIds.size,
      has_voted: !params.currentlyVoted,
    };

    return ok({
      hasVoted: !params.currentlyVoted,
      delta: params.currentlyVoted ? -1 : 1,
    });
  }

  const client = requireSupabaseClient();
  if (client.error) return client;

  if (!params.userId) {
    return fail('Sign in to vote on feedback.', 'UNAUTHENTICATED');
  }

  if (params.currentlyVoted) {
    const { error } = await client.data
      .from('feedback_votes')
      .delete()
      .eq('feedback_id', params.feedbackId)
      .eq('user_id', params.userId);

    if (error) {
      return fail(error.message, error.code);
    }
    return ok({ hasVoted: false, delta: -1 });
  }

  const { error } = await client.data.from('feedback_votes').insert({
    feedback_id: params.feedbackId,
    user_id: params.userId,
  });

  if (error) {
    return fail(error.message, error.code);
  }
  return ok({ hasVoted: true, delta: 1 });
}

export async function updateFeedbackTriage(params: {
  feedbackId: string;
  status: FeedbackStatus;
  priority: FeedbackPriority;
  isSuperAdmin: boolean;
  usePreviewMode?: boolean;
}): Promise<ServiceResult<{ status: FeedbackStatus; priority: FeedbackPriority; updated_at: string }>> {
  if (!params.isSuperAdmin) {
    return fail(
      'Only StandCore Platform Super Admins (is_super_admin = true) can update feedback status or priority.',
      'FORBIDDEN',
    );
  }

  const now = new Date().toISOString();

  if (params.usePreviewMode) {
    const target = previewFeedbackEntries.find(
      (entry) => entry.item.id === params.feedbackId,
    );
    if (!target) {
      return fail('Feedback item not found.', 'NOT_FOUND');
    }
    target.item = {
      ...target.item,
      status: params.status,
      priority: params.priority,
      updated_at: now,
    };
    return ok({
      status: params.status,
      priority: params.priority,
      updated_at: now,
    });
  }

  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data
    .from('app_feedback')
    .update({
      status: params.status,
      priority: params.priority,
      updated_at: now,
    })
    .eq('id', params.feedbackId)
    .select('status, priority, updated_at')
    .single();

  if (error || !data) {
    return fail(
      error?.message ?? 'Unable to update feedback status.',
      error?.code,
    );
  }

  return ok(data);
}

export async function postOfficialFeedbackReply(params: {
  feedbackId: string;
  body: string;
  responderId?: string | null;
  isSuperAdmin: boolean;
  usePreviewMode?: boolean;
}): Promise<ServiceResult<FeedbackReplyPublic>> {
  if (!params.isSuperAdmin) {
    return fail(
      'Official StandCore Team replies are restricted to Platform Super Admins (is_super_admin = true).',
      'FORBIDDEN',
    );
  }

  const body = params.body.trim();
  if (body.length < 2 || body.length > 3000) {
    return fail('Reply must be between 2 and 3000 characters.', 'VALIDATION_ERROR');
  }

  const now = new Date().toISOString();

  if (params.usePreviewMode) {
    const target = previewFeedbackEntries.find(
      (entry) => entry.item.id === params.feedbackId,
    );
    if (!target) {
      return fail('Feedback item not found.', 'NOT_FOUND');
    }
    const reply: FeedbackReplyPublic = {
      id: `preview-reply-${Date.now()}`,
      feedback_id: params.feedbackId,
      body,
      is_official: true,
      created_at: now,
    };
    target.replies = [...target.replies, reply];
    return ok(reply);
  }

  const client = requireSupabaseClient();
  if (client.error) return client;

  if (!params.responderId) {
    return fail('Authenticated Super Admin session required.', 'UNAUTHENTICATED');
  }

  const { data, error } = await client.data
    .from('feedback_replies')
    .insert({
      feedback_id: params.feedbackId,
      responder_id: params.responderId,
      body,
      is_official: true,
    })
    .select('id, feedback_id, body, is_official, created_at')
    .single();

  if (error || !data) {
    return fail(
      error?.message ?? 'Unable to post official reply.',
      error?.code,
    );
  }

  return ok(data);
}
