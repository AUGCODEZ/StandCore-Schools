import type {
  CommunityChannel,
  CommunityReply,
  CommunityThread,
  UserRole,
} from '../types/database';
import {
  extractEdgeFunctionError,
  fail,
  ok,
  requireSupabaseClient,
  type ServiceResult,
} from './base';
import { getCurrentUserProfile } from './profiles.service';

export interface CommunityThreadWithSupport extends CommunityThread {
  has_supported: boolean;
}

export interface CreateCommunityChannelInput {
  schoolId: string;
  name: string;
  description?: string;
  category?: string;
  isReadOnly?: boolean;
  slowModeSeconds?: number;
}

export interface UpdateCommunityChannelInput {
  name?: string;
  slug?: string;
  description?: string | null;
  category?: string;
  is_read_only?: boolean;
  slow_mode_seconds?: number;
  position_index?: number;
}

export interface CreateCommunityThreadInput {
  schoolId: string;
  channelId: string;
  title: string;
  body: string;
}

export interface CreateCommunityReplyInput {
  threadId: string;
  schoolId?: string;
  body: string;
}

export interface ModerateCommunityThreadInput {
  is_pinned?: boolean;
  is_locked?: boolean;
  is_hidden?: boolean;
}

export interface ToggleThreadSupportResult {
  threadId: string;
  supported: boolean;
  supportCount: number;
}

export interface CommunityRealtimeCallbacks {
  onChannelsChanged?: () => void;
  onThreadInsert?: (thread: CommunityThread) => void;
  onThreadUpdate?: (thread: CommunityThread) => void;
  onThreadDelete?: (threadId: string) => void;
  onReplyInsert?: (reply: CommunityReply) => void;
  onReplyUpdate?: (reply: CommunityReply) => void;
  onReplyDelete?: (replyId: string, threadId?: string) => void;
}

export const COMMUNITY_CATEGORY_OPTIONS = ['Campus', 'Classes & Clubs'] as const;

export const SLOW_MODE_PRESETS = [
  { label: 'Off', seconds: 0 },
  { label: '15 seconds', seconds: 15 },
  { label: '30 seconds', seconds: 30 },
  { label: '1 minute', seconds: 60 },
  { label: '5 minutes', seconds: 300 },
] as const;

export function slugifyChannelName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function formatCommunityRoleLabel(role: UserRole): string {
  switch (role) {
    case 'principal':
      return 'Principal';
    case 'teacher':
      return 'Teacher';
    case 'administrator':
      return 'Administrator';
    case 'counsellor':
      return 'Counsellor';
    case 'super_admin':
      return 'Super Admin';
    case 'student':
    default:
      return 'Student';
  }
}

/**
 * Only teacher, administrator, principal, or Platform Super Admin may manage channels
 * or moderate community threads/replies.
 */
export function canModerateCommunity(
  role: UserRole,
  isSuperAdmin = false,
): boolean {
  return (
    isSuperAdmin ||
    role === 'teacher' ||
    role === 'administrator' ||
    role === 'principal' ||
    role === 'super_admin'
  );
}

export function validateCommunityChannelInput(input: {
  name: string;
  category?: string;
  slowModeSeconds?: number;
}): string | null {
  const trimmed = input.name.trim();
  const slug = slugifyChannelName(trimmed);
  if (trimmed.length < 2 || trimmed.length > 48) {
    return 'Channel name must be between 2 and 48 characters.';
  }
  if (!/^[a-z0-9-]{2,48}$/.test(slug)) {
    return 'Channel name must produce a valid slug (letters, numbers, or hyphens).';
  }
  if (input.slowModeSeconds !== undefined && (input.slowModeSeconds < 0 || input.slowModeSeconds > 3600)) {
    return 'Slow mode interval must be between 0 and 3600 seconds.';
  }
  if (input.category !== undefined && input.category.trim().length < 2) {
    return 'Category name must be at least 2 characters.';
  }
  return null;
}

export function validateCommunityThreadInput(input: {
  channelId: string;
  title: string;
  body: string;
}): string | null {
  if (!input.channelId.trim()) {
    return 'Select a community channel before posting.';
  }
  const trimmedTitle = input.title.trim();
  if (trimmedTitle.length < 2 || trimmedTitle.length > 160) {
    return 'Post title must be between 2 and 160 characters.';
  }
  const trimmedBody = input.body.trim();
  if (trimmedBody.length < 2 || trimmedBody.length > 4000) {
    return 'Post message must be between 2 and 4000 characters.';
  }
  return null;
}

export function validateCommunityReplyBody(body: string): string | null {
  const trimmed = body.trim();
  if (trimmed.length < 1 || trimmed.length > 3000) {
    return 'Reply must be between 1 and 3000 characters.';
  }
  return null;
}

export function sortCommunityThreads<T extends CommunityThread>(threads: T[]): T[] {
  return [...threads].sort((a, b) => {
    if (a.is_pinned !== b.is_pinned) {
      return a.is_pinned ? -1 : 1;
    }
    const timeDiff =
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    if (timeDiff !== 0) return timeDiff;
    return b.support_count - a.support_count;
  });
}

async function normalizeCommunityError<T = never>(
  error: unknown,
  fallbackMessage: string,
): Promise<ServiceResult<T>> {
  const parsed = await extractEdgeFunctionError(error, fallbackMessage);
  const lower = parsed.message.toLowerCase();

  if (lower.includes('read-only')) {
    return fail(
      'This channel is staff-only read-only. Students can reply on unlocked threads and add support.',
      'CHANNEL_READ_ONLY',
    );
  }
  if (lower.includes('slow mode active')) {
    return fail(parsed.message, 'SLOW_MODE_ACTIVE');
  }
  if (lower.includes('thread is locked')) {
    return fail(
      'This thread is locked by staff and no longer accepts replies.',
      'THREAD_LOCKED',
    );
  }
  if (lower.includes('community_channels_school_slug_unique')) {
    return fail(
      'A channel with that slug already exists in this school.',
      'DUPLICATE_CHANNEL',
    );
  }
  if (lower.includes('row-level security')) {
    return fail(
      'You do not have permission to perform this action in this channel.',
      'PERMISSION_DENIED',
    );
  }
  if (lower.includes('suspended')) {
    return fail(
      'School Community actions are disabled while this campus is suspended.',
      'SCHOOL_SUSPENDED',
    );
  }

  return fail(parsed.message, parsed.code);
}

/**
 * Lists dynamic channels belonging to a single school ordered by position_index.
 */
export async function listChannelsBySchool(
  schoolId: string,
): Promise<ServiceResult<CommunityChannel[]>> {
  if (!schoolId) {
    return fail('School context is required to load channels.', 'VALIDATION_ERROR');
  }

  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data
    .from('community_channels')
    .select('*')
    .eq('school_id', schoolId)
    .order('position_index', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) {
    return normalizeCommunityError(error, 'Unable to load community channels.');
  }

  return ok((data ?? []) as CommunityChannel[]);
}

/**
 * Staff-only channel creation (teacher, administrator, principal, super_admin).
 */
export async function createChannel(
  input: CreateCommunityChannelInput,
): Promise<ServiceResult<CommunityChannel>> {
  if (!input.schoolId) {
    return fail('School context is required.', 'VALIDATION_ERROR');
  }

  const validationErr = validateCommunityChannelInput({
    name: input.name,
    category: input.category,
    slowModeSeconds: input.slowModeSeconds,
  });
  if (validationErr) {
    return fail(validationErr, 'VALIDATION_ERROR');
  }

  const client = requireSupabaseClient();
  if (client.error) return client;

  const slug = slugifyChannelName(input.name);
  const { data: existing } = await client.data
    .from('community_channels')
    .select('position_index')
    .eq('school_id', input.schoolId)
    .order('position_index', { ascending: false })
    .limit(1);

  const nextPos =
    existing && existing.length > 0
      ? Number((existing[0] as { position_index: number }).position_index) + 1
      : 0;

  const { data, error } = await client.data
    .from('community_channels')
    .insert({
      school_id: input.schoolId,
      slug,
      name: slug,
      description: input.description?.trim() || null,
      category: input.category?.trim() || 'Classes & Clubs',
      is_read_only: Boolean(input.isReadOnly),
      slow_mode_seconds: Math.max(0, Math.min(3600, input.slowModeSeconds ?? 0)),
      position_index: nextPos,
    })
    .select('*')
    .single();

  if (error || !data) {
    return normalizeCommunityError(error, 'Unable to create channel.');
  }

  return ok(data as CommunityChannel);
}

/**
 * Staff-only channel update (name, description, category, read-only, slow-mode, ordering).
 */
export async function updateChannel(
  channelId: string,
  updates: UpdateCommunityChannelInput,
): Promise<ServiceResult<CommunityChannel>> {
  if (!channelId) {
    return fail('Channel ID is required.', 'VALIDATION_ERROR');
  }

  if (updates.name !== undefined) {
    const err = validateCommunityChannelInput({
      name: updates.name,
      category: updates.category,
      slowModeSeconds: updates.slow_mode_seconds,
    });
    if (err) return fail(err, 'VALIDATION_ERROR');
  }

  const client = requireSupabaseClient();
  if (client.error) return client;

  const payload: UpdateCommunityChannelInput = {
    ...(updates.name !== undefined
      ? {
          name: slugifyChannelName(updates.name),
          slug: slugifyChannelName(updates.slug ?? updates.name),
        }
      : {}),
    ...(updates.description !== undefined
      ? { description: updates.description?.trim() || null }
      : {}),
    ...(updates.category !== undefined ? { category: updates.category.trim() } : {}),
    ...(updates.is_read_only !== undefined ? { is_read_only: updates.is_read_only } : {}),
    ...(updates.slow_mode_seconds !== undefined
      ? { slow_mode_seconds: Math.max(0, Math.min(3600, updates.slow_mode_seconds)) }
      : {}),
    ...(updates.position_index !== undefined
      ? { position_index: updates.position_index }
      : {}),
  };

  const { data, error } = await client.data
    .from('community_channels')
    .update(payload)
    .eq('id', channelId)
    .select('*')
    .single();

  if (error || !data) {
    return normalizeCommunityError(error, 'Unable to update channel settings.');
  }

  return ok(data as CommunityChannel);
}

/**
 * Swaps position_index between adjacent channels inside the same category.
 */
export async function reorderChannel(
  channels: CommunityChannel[],
  channelId: string,
  direction: 'up' | 'down',
): Promise<ServiceResult<null>> {
  const target = channels.find((c) => c.id === channelId);
  if (!target) {
    return fail('Channel not found.', 'NOT_FOUND');
  }

  const sameCategory = channels
    .filter((c) => c.category === target.category)
    .sort((a, b) => a.position_index - b.position_index);
  const idx = sameCategory.findIndex((c) => c.id === channelId);
  const neighborIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (neighborIdx < 0 || neighborIdx >= sameCategory.length) {
    return ok(null);
  }

  const neighbor = sameCategory[neighborIdx];
  const res1 = await updateChannel(target.id, { position_index: neighbor.position_index });
  if (res1.error) return res1;
  const res2 = await updateChannel(neighbor.id, { position_index: target.position_index });
  if (res2.error) return res2;
  return ok(null);
}

/**
 * Fetches threads for a school + channel_id ordered pinned-first, then newest,
 * enriched with whether the current user has supported each thread.
 */
export async function listThreadsByChannel(
  schoolId: string,
  channelId: string,
): Promise<ServiceResult<CommunityThreadWithSupport[]>> {
  if (!schoolId || !channelId) {
    return fail('School and channel context are required.', 'VALIDATION_ERROR');
  }

  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data: threads, error } = await client.data
    .from('community_threads')
    .select('*')
    .eq('school_id', schoolId)
    .eq('channel_id', channelId)
    .order('is_pinned', { ascending: false })
    .order('created_at', { ascending: false })
    .order('support_count', { ascending: false });

  if (error) {
    return normalizeCommunityError(error, 'Unable to load channel threads.');
  }

  const rows = (threads ?? []) as CommunityThread[];
  if (rows.length === 0) {
    return ok([]);
  }

  const { data: authData } = await client.data.auth.getUser();
  const userId = authData.user?.id;
  if (!userId) {
    return ok(rows.map((t) => ({ ...t, has_supported: false })));
  }

  const { data: supportRows, error: supportErr } = await client.data
    .from('community_thread_supports')
    .select('thread_id')
    .eq('user_id', userId)
    .in(
      'thread_id',
      rows.map((r) => r.id),
    );

  if (supportErr) {
    return ok(rows.map((t) => ({ ...t, has_supported: false })));
  }

  const supportedSet = new Set(
    (supportRows ?? []).map((item) => (item as { thread_id: string }).thread_id),
  );

  return ok(
    sortCommunityThreads(
      rows.map((thread) => ({
        ...thread,
        has_supported: supportedSet.has(thread.id),
      })),
    ),
  );
}

/**
 * Creates a new School Community post inside a channel.
 * DB triggers enforce read-only permissions, slow-mode interval, and author identity snapshot.
 */
export async function createThread(
  input: CreateCommunityThreadInput,
): Promise<ServiceResult<CommunityThreadWithSupport>> {
  if (!input.schoolId) {
    return fail('School context is required before posting.', 'VALIDATION_ERROR');
  }

  const validationErr = validateCommunityThreadInput(input);
  if (validationErr) {
    return fail(validationErr, 'VALIDATION_ERROR');
  }

  const client = requireSupabaseClient();
  if (client.error) return client;

  const profileResult = await getCurrentUserProfile();
  if (profileResult.error) {
    return fail(profileResult.error.message, profileResult.error.code);
  }
  const profile = profileResult.data;

  const { data, error } = await client.data
    .from('community_threads')
    .insert({
      school_id: input.schoolId,
      channel_id: input.channelId,
      author_id: profile.id,
      author_name: profile.full_name?.trim() || 'Campus Member',
      author_school_user_id:
        profile.school_user_id?.trim() || profile.role.toUpperCase(),
      author_role: profile.role,
      title: input.title.trim(),
      body: input.body.trim(),
    })
    .select('*')
    .single();

  if (error || !data) {
    return normalizeCommunityError(error, 'Unable to publish your post.');
  }

  return ok({
    ...(data as CommunityThread),
    has_supported: false,
  });
}

/**
 * Toggles the current user's support reaction on a thread and returns synchronized count.
 */
export async function toggleThreadSupport(
  threadId: string,
  schoolId?: string,
): Promise<ServiceResult<ToggleThreadSupportResult>> {
  if (!threadId) {
    return fail('Thread ID is required.', 'VALIDATION_ERROR');
  }

  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data: authData, error: authErr } = await client.data.auth.getUser();
  if (authErr || !authData.user) {
    return fail('Sign in to support community threads.', 'UNAUTHENTICATED');
  }

  const userId = authData.user.id;

  const { data: existing, error: checkErr } = await client.data
    .from('community_thread_supports')
    .select('thread_id')
    .eq('thread_id', threadId)
    .eq('user_id', userId)
    .maybeSingle();

  if (checkErr) {
    return normalizeCommunityError(checkErr, 'Unable to check support status.');
  }

  let supported = false;
  if (existing) {
    const { error: deleteErr } = await client.data
      .from('community_thread_supports')
      .delete()
      .eq('thread_id', threadId)
      .eq('user_id', userId);

    if (deleteErr) {
      return normalizeCommunityError(deleteErr, 'Unable to remove support.');
    }
    supported = false;
  } else {
    let resolvedSchoolId = schoolId ?? '';
    if (!resolvedSchoolId) {
      const { data: threadRow } = await client.data
        .from('community_threads')
        .select('school_id')
        .eq('id', threadId)
        .maybeSingle();
      resolvedSchoolId = (threadRow as { school_id?: string } | null)?.school_id ?? '';
    }

    const { error: insertErr } = await client.data
      .from('community_thread_supports')
      .insert({
        thread_id: threadId,
        user_id: userId,
        school_id: resolvedSchoolId,
      });

    if (insertErr) {
      return normalizeCommunityError(insertErr, 'Unable to add support.');
    }
    supported = true;
  }

  const { data: refreshed, error: refreshErr } = await client.data
    .from('community_threads')
    .select('support_count')
    .eq('id', threadId)
    .maybeSingle();

  if (refreshErr) {
    return normalizeCommunityError(refreshErr, 'Support updated, but failed to refresh count.');
  }

  return ok({
    threadId,
    supported,
    supportCount: (refreshed as { support_count?: number } | null)?.support_count ?? 0,
  });
}

export async function listThreadReplies(
  threadId: string,
): Promise<ServiceResult<CommunityReply[]>> {
  if (!threadId) {
    return fail('Thread ID is required.', 'VALIDATION_ERROR');
  }

  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data
    .from('community_replies')
    .select('*')
    .eq('thread_id', threadId)
    .order('created_at', { ascending: true });

  if (error) {
    return normalizeCommunityError(error, 'Unable to load replies.');
  }

  return ok((data ?? []) as CommunityReply[]);
}

export async function createReply(
  input: CreateCommunityReplyInput,
): Promise<ServiceResult<CommunityReply>> {
  if (!input.threadId) {
    return fail('Thread ID is required.', 'VALIDATION_ERROR');
  }

  const bodyErr = validateCommunityReplyBody(input.body);
  if (bodyErr) {
    return fail(bodyErr, 'VALIDATION_ERROR');
  }

  const client = requireSupabaseClient();
  if (client.error) return client;

  const profileResult = await getCurrentUserProfile();
  if (profileResult.error) {
    return fail(profileResult.error.message, profileResult.error.code);
  }
  const profile = profileResult.data;

  let resolvedSchoolId = input.schoolId || profile.school_id || '';
  if (!resolvedSchoolId) {
    const { data: parentThread } = await client.data
      .from('community_threads')
      .select('school_id')
      .eq('id', input.threadId)
      .maybeSingle();
    resolvedSchoolId = (parentThread as { school_id?: string } | null)?.school_id ?? '';
  }

  const { data, error } = await client.data
    .from('community_replies')
    .insert({
      thread_id: input.threadId,
      school_id: resolvedSchoolId,
      author_id: profile.id,
      author_name: profile.full_name?.trim() || 'Campus Member',
      author_school_user_id:
        profile.school_user_id?.trim() || profile.role.toUpperCase(),
      author_role: profile.role,
      body: input.body.trim(),
    })
    .select('*')
    .single();

  if (error || !data) {
    return normalizeCommunityError(error, 'Unable to post reply.');
  }

  return ok(data as CommunityReply);
}

export async function moderateThread(
  threadId: string,
  updates: ModerateCommunityThreadInput,
): Promise<ServiceResult<CommunityThread>> {
  if (!threadId) {
    return fail('Thread ID is required.', 'VALIDATION_ERROR');
  }

  const client = requireSupabaseClient();
  if (client.error) return client;

  const payload: ModerateCommunityThreadInput = {
    ...(updates.is_pinned !== undefined ? { is_pinned: updates.is_pinned } : {}),
    ...(updates.is_locked !== undefined ? { is_locked: updates.is_locked } : {}),
    ...(updates.is_hidden !== undefined ? { is_hidden: updates.is_hidden } : {}),
  };

  const { data, error } = await client.data
    .from('community_threads')
    .update(payload)
    .eq('id', threadId)
    .select('*')
    .single();

  if (error || !data) {
    return normalizeCommunityError(error, 'Unable to update thread moderation state.');
  }

  return ok(data as CommunityThread);
}

export async function hideReply(
  replyId: string,
  isHidden: boolean,
): Promise<ServiceResult<CommunityReply>> {
  if (!replyId) {
    return fail('Reply ID is required.', 'VALIDATION_ERROR');
  }

  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data
    .from('community_replies')
    .update({ is_hidden: isHidden })
    .eq('id', replyId)
    .select('*')
    .single();

  if (error || !data) {
    return normalizeCommunityError(error, 'Unable to update reply visibility.');
  }

  return ok(data as CommunityReply);
}

export async function deleteThread(threadId: string): Promise<ServiceResult<null>> {
  if (!threadId) {
    return fail('Thread ID is required.', 'VALIDATION_ERROR');
  }

  const client = requireSupabaseClient();
  if (client.error) return client;

  const { error } = await client.data
    .from('community_threads')
    .delete()
    .eq('id', threadId);

  if (error) {
    return normalizeCommunityError(error, 'Unable to delete thread.');
  }

  return ok(null);
}

export async function deleteReply(replyId: string): Promise<ServiceResult<null>> {
  if (!replyId) {
    return fail('Reply ID is required.', 'VALIDATION_ERROR');
  }

  const client = requireSupabaseClient();
  if (client.error) return client;

  const { error } = await client.data
    .from('community_replies')
    .delete()
    .eq('id', replyId);

  if (error) {
    return normalizeCommunityError(error, 'Unable to delete reply.');
  }

  return ok(null);
}

/**
 * Subscribes to Supabase Realtime postgres_changes filtered by school_id
 * for live updates on community_channels, community_threads, and community_replies.
 */
export function subscribeToSchoolCommunity(
  schoolId: string,
  callbacks: CommunityRealtimeCallbacks,
): () => void {
  if (!schoolId) return () => {};
  const client = requireSupabaseClient();
  if (client.error) return () => {};

  const filter = `school_id=eq.${schoolId}`;
  const channel = client.data
    .channel(`school-community:${schoolId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'community_channels', filter },
      () => {
        callbacks.onChannelsChanged?.();
      },
    )
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'community_threads', filter },
      (payload) => {
        callbacks.onThreadInsert?.(payload.new as CommunityThread);
      },
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'community_threads', filter },
      (payload) => {
        callbacks.onThreadUpdate?.(payload.new as CommunityThread);
      },
    )
    .on(
      'postgres_changes',
      { event: 'DELETE', schema: 'public', table: 'community_threads', filter },
      (payload) => {
        const deletedId = (payload.old as { id?: string } | null)?.id;
        if (deletedId) callbacks.onThreadDelete?.(deletedId);
      },
    )
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'community_replies', filter },
      (payload) => {
        callbacks.onReplyInsert?.(payload.new as CommunityReply);
      },
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'community_replies', filter },
      (payload) => {
        callbacks.onReplyUpdate?.(payload.new as CommunityReply);
      },
    )
    .on(
      'postgres_changes',
      { event: 'DELETE', schema: 'public', table: 'community_replies', filter },
      (payload) => {
        const oldRow = payload.old as { id?: string; thread_id?: string } | null;
        if (oldRow?.id) {
          callbacks.onReplyDelete?.(oldRow.id, oldRow.thread_id);
        }
      },
    )
    .subscribe();

  return () => {
    void client.data.removeChannel(channel);
  };
}
