import type {
  Announcement,
  AnnouncementCategory,
  CommunityChannel,
  CommunityThread,
  Poll,
  PollOption,
  PollStatus,
  SchoolEvent,
  SupportSession,
  SupportSessionStatus,
  UserRole,
} from '../types/database';
import {
  extractEdgeFunctionError,
  fail,
  ok,
  requireSupabaseClient,
  type ServiceResult,
} from './base';
import { listGrievancesForRole } from './grievances.service';
import { getCurrentUserProfile } from './profiles.service';
import { getPlatformSchoolsOverview } from './schools.service';

export interface AnnouncementWithRead extends Announcement {
  has_read: boolean;
}

export interface PollWithOptions extends Poll {
  options: PollOption[];
  user_option_id: string | null;
}

export interface EventWithRsvp extends SchoolEvent {
  has_rsvped: boolean;
}

export interface RecentActivityEntry {
  id: string;
  kind: 'announcement' | 'thread' | 'poll' | 'event';
  title: string;
  subtitle: string;
  createdAt: string;
}

export interface DashboardCampusSummary {
  channelsCount: number;
  discussionsCount: number;
  clubThreadsCount: number;
  activePollsCount: number;
  pollVotesCount: number;
  noticesReadCount: number;
  eventRsvpsCount: number;
  myGrievancesCount: number;
  sessionsCount: number;
  recentAnnouncements: Announcement[];
  upcomingEvents: SchoolEvent[];
  recentActivities: RecentActivityEntry[];
  platformSchoolsCount: number;
  platformActiveUsersCount: number;
}

async function mapCampusError<T = never>(
  error: unknown,
  fallback: string,
): Promise<ServiceResult<T>> {
  const parsed = await extractEdgeFunctionError(error, fallback);
  const lower = parsed.message.toLowerCase();
  if (lower.includes('row-level security')) {
    return fail(
      'You do not have permission to perform this action in your school.',
      'PERMISSION_DENIED',
    );
  }
  return fail(parsed.message, parsed.code);
}

// ---------------------------------------------------------------------------
// 1. Announcements
// ---------------------------------------------------------------------------

export async function listAnnouncements(
  schoolId: string,
  category?: AnnouncementCategory | 'All',
): Promise<ServiceResult<AnnouncementWithRead[]>> {
  if (!schoolId) return fail('School context required.', 'VALIDATION_ERROR');
  const client = requireSupabaseClient();
  if (client.error) return client;

  let query = client.data
    .from('announcements')
    .select('*')
    .eq('school_id', schoolId)
    .order('is_pinned', { ascending: false })
    .order('created_at', { ascending: false });

  if (category && category !== 'All') {
    query = query.eq('category', category);
  }

  const { data, error } = await query;
  if (error) return mapCampusError(error, 'Unable to load announcements.');

  const rows = (data ?? []) as Announcement[];
  if (rows.length === 0) return ok([]);

  const { data: authData } = await client.data.auth.getUser();
  const userId = authData.user?.id;
  if (!userId) return ok(rows.map((r) => ({ ...r, has_read: false })));

  const { data: reads } = await client.data
    .from('announcement_reads')
    .select('announcement_id')
    .eq('user_id', userId)
    .in('announcement_id', rows.map((r) => r.id));

  const readSet = new Set(
    (reads ?? []).map((item) => (item as { announcement_id: string }).announcement_id),
  );

  return ok(rows.map((r) => ({ ...r, has_read: readSet.has(r.id) })));
}

export async function createAnnouncement(input: {
  schoolId: string;
  category: AnnouncementCategory;
  title: string;
  body: string;
  isPinned?: boolean;
}): Promise<ServiceResult<AnnouncementWithRead>> {
  if (!input.schoolId) return fail('School context required.', 'VALIDATION_ERROR');
  const title = input.title.trim();
  const body = input.body.trim();
  if (title.length < 2 || title.length > 160) {
    return fail('Title must be between 2 and 160 characters.', 'VALIDATION_ERROR');
  }
  if (body.length < 2 || body.length > 4000) {
    return fail('Notice body must be between 2 and 4000 characters.', 'VALIDATION_ERROR');
  }

  const client = requireSupabaseClient();
  if (client.error) return client;
  const prof = await getCurrentUserProfile();
  if (prof.error) return fail(prof.error.message, prof.error.code);

  const { data, error } = await client.data
    .from('announcements')
    .insert({
      school_id: input.schoolId,
      author_id: prof.data.id,
      author_name: prof.data.full_name?.trim() || 'School Staff',
      author_school_user_id:
        prof.data.school_user_id?.trim() || prof.data.role.toUpperCase(),
      author_role: prof.data.role,
      category: input.category,
      title,
      body,
      is_pinned: Boolean(input.isPinned),
    })
    .select('*')
    .single();

  if (error || !data) return mapCampusError(error, 'Unable to post announcement.');
  return ok({ ...(data as Announcement), has_read: false });
}

export async function markAnnouncementRead(
  announcementId: string,
  schoolId: string,
): Promise<ServiceResult<{ readCount: number }>> {
  const client = requireSupabaseClient();
  if (client.error) return client;
  const { data: authData } = await client.data.auth.getUser();
  if (!authData.user) return fail('Unauthenticated.', 'UNAUTHENTICATED');

  const { error } = await client.data
    .from('announcement_reads')
    .upsert(
      { announcement_id: announcementId, user_id: authData.user.id, school_id: schoolId },
      { onConflict: 'announcement_id,user_id', ignoreDuplicates: true },
    );

  if (error) return mapCampusError(error, 'Unable to acknowledge announcement.');

  const { data: updated } = await client.data
    .from('announcements')
    .select('read_count')
    .eq('id', announcementId)
    .maybeSingle();

  return ok({
    readCount: (updated as { read_count?: number } | null)?.read_count ?? 1,
  });
}

export async function toggleAnnouncementPin(
  announcementId: string,
  isPinned: boolean,
): Promise<ServiceResult<Announcement>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data
    .from('announcements')
    .update({ is_pinned: isPinned })
    .eq('id', announcementId)
    .select('*')
    .single();

  if (error || !data) return mapCampusError(error, 'Unable to update pin state.');
  return ok(data as Announcement);
}

export async function deleteAnnouncement(announcementId: string): Promise<ServiceResult<null>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const { error } = await client.data
    .from('announcements')
    .delete()
    .eq('id', announcementId);

  if (error) return mapCampusError(error, 'Unable to delete announcement.');
  return ok(null);
}

// ---------------------------------------------------------------------------
// 2. Polls & Surveys
// ---------------------------------------------------------------------------

export async function listPolls(
  schoolId: string,
  statusFilter?: PollStatus,
): Promise<ServiceResult<PollWithOptions[]>> {
  if (!schoolId) return fail('School context required.', 'VALIDATION_ERROR');
  const client = requireSupabaseClient();
  if (client.error) return client;

  let query = client.data
    .from('polls')
    .select('*')
    .eq('school_id', schoolId)
    .order('created_at', { ascending: false });

  if (statusFilter) {
    query = query.eq('status', statusFilter);
  }

  const { data: pollsData, error: pollsErr } = await query;
  if (pollsErr) return mapCampusError(pollsErr, 'Unable to load polls.');

  const pollRows = (pollsData ?? []) as Poll[];
  if (pollRows.length === 0) return ok([]);

  const pollIds = pollRows.map((p) => p.id);
  const { data: optionsData, error: optErr } = await client.data
    .from('poll_options')
    .select('*')
    .in('poll_id', pollIds)
    .order('position_index', { ascending: true });

  if (optErr) return mapCampusError(optErr, 'Unable to load poll options.');

  const { data: authData } = await client.data.auth.getUser();
  const userVoteMap = new Map<string, string>();
  if (authData.user) {
    const { data: votesData } = await client.data
      .from('poll_votes')
      .select('poll_id, option_id')
      .eq('user_id', authData.user.id)
      .in('poll_id', pollIds);

    for (const v of votesData ?? []) {
      const row = v as { poll_id: string; option_id: string };
      userVoteMap.set(row.poll_id, row.option_id);
    }
  }

  const optionsByPoll = new Map<string, PollOption[]>();
  for (const opt of (optionsData ?? []) as PollOption[]) {
    const arr = optionsByPoll.get(opt.poll_id) ?? [];
    arr.push(opt);
    optionsByPoll.set(opt.poll_id, arr);
  }

  return ok(
    pollRows.map((poll) => ({
      ...poll,
      options: optionsByPoll.get(poll.id) ?? [],
      user_option_id: userVoteMap.get(poll.id) ?? null,
    })),
  );
}

export async function createPoll(input: {
  schoolId: string;
  question: string;
  description?: string;
  options: string[];
  closesAt?: string | null;
}): Promise<ServiceResult<PollWithOptions>> {
  if (!input.schoolId) return fail('School context required.', 'VALIDATION_ERROR');
  const question = input.question.trim();
  const cleanedOptions = input.options.map((o) => o.trim()).filter(Boolean);

  if (question.length < 3 || question.length > 240) {
    return fail('Poll question must be between 3 and 240 characters.', 'VALIDATION_ERROR');
  }
  if (cleanedOptions.length < 2 || cleanedOptions.length > 6) {
    return fail('Provide between 2 and 6 response options.', 'VALIDATION_ERROR');
  }

  const client = requireSupabaseClient();
  if (client.error) return client;
  const prof = await getCurrentUserProfile();
  if (prof.error) return fail(prof.error.message, prof.error.code);

  const { data: pollData, error: pollErr } = await client.data
    .from('polls')
    .insert({
      school_id: input.schoolId,
      author_id: prof.data.id,
      author_name: prof.data.full_name?.trim() || 'School Staff',
      author_role: prof.data.role,
      question,
      description: input.description?.trim() || null,
      status: 'active',
      closes_at: input.closesAt || null,
    })
    .select('*')
    .single();

  if (pollErr || !pollData) return mapCampusError(pollErr, 'Unable to create poll.');

  const createdPoll = pollData as Poll;
  const { data: insertedOptions, error: optErr } = await client.data
    .from('poll_options')
    .insert(
      cleanedOptions.map((text, index) => ({
        poll_id: createdPoll.id,
        school_id: createdPoll.school_id,
        option_text: text,
        position_index: index,
      })),
    )
    .select('*')
    .order('position_index', { ascending: true });

  if (optErr) return mapCampusError(optErr, 'Poll created, but failed saving options.');

  return ok({
    ...createdPoll,
    options: (insertedOptions ?? []) as PollOption[],
    user_option_id: null,
  });
}

export async function votePoll(input: {
  pollId: string;
  optionId: string;
  schoolId: string;
}): Promise<ServiceResult<null>> {
  const client = requireSupabaseClient();
  if (client.error) return client;
  const { data: authData } = await client.data.auth.getUser();
  if (!authData.user) return fail('Sign in to vote in polls.', 'UNAUTHENTICATED');

  const { error } = await client.data
    .from('poll_votes')
    .upsert(
      {
        poll_id: input.pollId,
        user_id: authData.user.id,
        option_id: input.optionId,
        school_id: input.schoolId,
      },
      { onConflict: 'poll_id,user_id' },
    );

  if (error) return mapCampusError(error, 'Unable to record vote.');
  return ok(null);
}

export async function updatePollStatus(
  pollId: string,
  status: PollStatus,
): Promise<ServiceResult<Poll>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data
    .from('polls')
    .update({ status })
    .eq('id', pollId)
    .select('*')
    .single();

  if (error || !data) return mapCampusError(error, 'Unable to update poll status.');
  return ok(data as Poll);
}

export async function deletePoll(pollId: string): Promise<ServiceResult<null>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const { error } = await client.data.from('polls').delete().eq('id', pollId);
  if (error) return mapCampusError(error, 'Unable to delete poll.');
  return ok(null);
}

// ---------------------------------------------------------------------------
// 3. Events & RSVPs
// ---------------------------------------------------------------------------

export async function listEvents(
  schoolId: string,
  view: 'Upcoming' | 'Past' | 'all' = 'all',
): Promise<ServiceResult<EventWithRsvp[]>> {
  if (!schoolId) return fail('School context required.', 'VALIDATION_ERROR');
  const client = requireSupabaseClient();
  if (client.error) return client;

  const nowIso = new Date().toISOString();
  let query = client.data
    .from('events')
    .select('*')
    .eq('school_id', schoolId);

  if (view === 'Upcoming') {
    query = query.gte('starts_at', nowIso).order('starts_at', { ascending: true });
  } else if (view === 'Past') {
    query = query.lt('starts_at', nowIso).order('starts_at', { ascending: false });
  } else {
    query = query.order('starts_at', { ascending: true });
  }

  const { data, error } = await query;
  if (error) return mapCampusError(error, 'Unable to load events.');

  const rows = (data ?? []) as SchoolEvent[];
  if (rows.length === 0) return ok([]);

  const { data: authData } = await client.data.auth.getUser();
  const rsvpSet = new Set<string>();
  if (authData.user) {
    const { data: rsvps } = await client.data
      .from('event_rsvps')
      .select('event_id')
      .eq('user_id', authData.user.id)
      .in('event_id', rows.map((e) => e.id));

    for (const r of rsvps ?? []) {
      rsvpSet.add((r as { event_id: string }).event_id);
    }
  }

  return ok(rows.map((e) => ({ ...e, has_rsvped: rsvpSet.has(e.id) })));
}

export async function createEvent(input: {
  schoolId: string;
  academicYearId?: string | null;
  title: string;
  description?: string;
  location?: string;
  startsAt: string;
  endsAt?: string | null;
}): Promise<ServiceResult<EventWithRsvp>> {
  if (!input.schoolId) return fail('School context required.', 'VALIDATION_ERROR');
  const title = input.title.trim();
  if (title.length < 2 || title.length > 160) {
    return fail('Event title must be between 2 and 160 characters.', 'VALIDATION_ERROR');
  }
  if (!input.startsAt) {
    return fail('Event start date/time is required.', 'VALIDATION_ERROR');
  }

  const client = requireSupabaseClient();
  if (client.error) return client;
  const prof = await getCurrentUserProfile();
  if (prof.error) return fail(prof.error.message, prof.error.code);

  const { data, error } = await client.data
    .from('events')
    .insert({
      school_id: input.schoolId,
      academic_year_id: input.academicYearId ?? null,
      author_id: prof.data.id,
      author_name: prof.data.full_name?.trim() || 'School Staff',
      title,
      description: input.description?.trim() || null,
      location: input.location?.trim() || '',
      starts_at: input.startsAt,
      ends_at: input.endsAt || null,
    })
    .select('*')
    .single();

  if (error || !data) return mapCampusError(error, 'Unable to schedule event.');
  return ok({ ...(data as SchoolEvent), has_rsvped: false });
}

export async function toggleEventRsvp(
  eventId: string,
  schoolId: string,
): Promise<ServiceResult<{ rsvped: boolean; rsvpCount: number }>> {
  const client = requireSupabaseClient();
  if (client.error) return client;
  const { data: authData } = await client.data.auth.getUser();
  if (!authData.user) return fail('Sign in to RSVP.', 'UNAUTHENTICATED');

  const userId = authData.user.id;
  const { data: existing } = await client.data
    .from('event_rsvps')
    .select('event_id')
    .eq('event_id', eventId)
    .eq('user_id', userId)
    .maybeSingle();

  let rsvped = false;
  if (existing) {
    const { error } = await client.data
      .from('event_rsvps')
      .delete()
      .eq('event_id', eventId)
      .eq('user_id', userId);
    if (error) return mapCampusError(error, 'Unable to cancel RSVP.');
    rsvped = false;
  } else {
    const { error } = await client.data
      .from('event_rsvps')
      .insert({ event_id: eventId, user_id: userId, school_id: schoolId });
    if (error) return mapCampusError(error, 'Unable to submit RSVP.');
    rsvped = true;
  }

  const { data: refreshed } = await client.data
    .from('events')
    .select('rsvp_count')
    .eq('id', eventId)
    .maybeSingle();

  return ok({
    rsvped,
    rsvpCount: (refreshed as { rsvp_count?: number } | null)?.rsvp_count ?? 0,
  });
}

export async function deleteEvent(eventId: string): Promise<ServiceResult<null>> {
  const client = requireSupabaseClient();
  if (client.error) return client;
  const { error } = await client.data.from('events').delete().eq('id', eventId);
  if (error) return mapCampusError(error, 'Unable to delete event.');
  return ok(null);
}

// ---------------------------------------------------------------------------
// 4. Support Sessions (Counsellor & Principal)
// ---------------------------------------------------------------------------

export async function listSupportSessions(
  schoolId: string,
): Promise<ServiceResult<SupportSession[]>> {
  if (!schoolId) return fail('School context required.', 'VALIDATION_ERROR');
  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data
    .from('support_sessions')
    .select('*')
    .eq('school_id', schoolId)
    .order('scheduled_for', { ascending: true });

  if (error) return mapCampusError(error, 'Unable to load support sessions.');
  return ok((data ?? []) as SupportSession[]);
}

export async function createSupportSession(input: {
  schoolId: string;
  studentLabel: string;
  topic: string;
  notes?: string;
  scheduledFor: string;
}): Promise<ServiceResult<SupportSession>> {
  if (!input.schoolId) return fail('School context required.', 'VALIDATION_ERROR');
  const topic = input.topic.trim();
  if (topic.length < 2 || topic.length > 200) {
    return fail('Session topic must be between 2 and 200 characters.', 'VALIDATION_ERROR');
  }
  if (!input.scheduledFor) {
    return fail('Schedule date and time is required.', 'VALIDATION_ERROR');
  }

  const client = requireSupabaseClient();
  if (client.error) return client;
  const prof = await getCurrentUserProfile();
  if (prof.error) return fail(prof.error.message, prof.error.code);

  const { data, error } = await client.data
    .from('support_sessions')
    .insert({
      school_id: input.schoolId,
      counsellor_id: prof.data.id,
      counsellor_name: prof.data.full_name?.trim() || 'Support Counsellor',
      student_label: input.studentLabel.trim(),
      topic,
      notes: input.notes?.trim() || '',
      scheduled_for: input.scheduledFor,
      status: 'scheduled',
    })
    .select('*')
    .single();

  if (error || !data) return mapCampusError(error, 'Unable to schedule session.');
  return ok(data as SupportSession);
}

export async function updateSupportSessionStatus(
  sessionId: string,
  status: SupportSessionStatus,
): Promise<ServiceResult<SupportSession>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data
    .from('support_sessions')
    .update({ status })
    .eq('id', sessionId)
    .select('*')
    .single();

  if (error || !data) return mapCampusError(error, 'Unable to update session.');
  return ok(data as SupportSession);
}

export async function deleteSupportSession(sessionId: string): Promise<ServiceResult<null>> {
  const client = requireSupabaseClient();
  if (client.error) return client;
  const { error } = await client.data
    .from('support_sessions')
    .delete()
    .eq('id', sessionId);
  if (error) return mapCampusError(error, 'Unable to delete session.');
  return ok(null);
}

// ---------------------------------------------------------------------------
// 5. Real-Data Dashboard & Insights Aggregator
// ---------------------------------------------------------------------------

export async function getDashboardCampusSummary(params: {
  schoolId: string | null;
  role: UserRole;
  canAccessGrievances: boolean;
  userId: string | null;
  isSuperAdmin: boolean;
}): Promise<DashboardCampusSummary> {
  const empty: DashboardCampusSummary = {
    channelsCount: 0,
    discussionsCount: 0,
    clubThreadsCount: 0,
    activePollsCount: 0,
    pollVotesCount: 0,
    noticesReadCount: 0,
    eventRsvpsCount: 0,
    myGrievancesCount: 0,
    sessionsCount: 0,
    recentAnnouncements: [],
    upcomingEvents: [],
    recentActivities: [],
    platformSchoolsCount: 0,
    platformActiveUsersCount: 0,
  };

  const client = requireSupabaseClient();
  if (client.error) return empty;

  if (params.isSuperAdmin && !params.schoolId) {
    const overview = await getPlatformSchoolsOverview();
    if (!overview.error) {
      const schools = overview.data;
      empty.platformSchoolsCount = schools.length;
      empty.platformActiveUsersCount = schools.reduce(
        (acc, s) =>
          acc +
          Number(s.student_count ?? 0) +
          Number(s.teacher_count ?? 0) +
          Number(s.staff_count ?? 0),
        0,
      );
      empty.recentActivities = schools.slice(0, 4).map((s) => ({
        id: `school-${s.id}`,
        kind: 'event',
        title: `${s.name} (${s.school_code})`,
        subtitle: `Status: ${s.status.toUpperCase()} · ${s.student_count} students`,
        createdAt: s.updated_at,
      }));
    }
    return empty;
  }

  if (!params.schoolId) return empty;
  const schoolId = params.schoolId;
  const nowIso = new Date().toISOString();

  const [channelsRes, threadsRes, announcementsRes, pollsRes, eventsRes] =
    await Promise.all([
      client.data
        .from('community_channels')
        .select('id, slug')
        .eq('school_id', schoolId),
      client.data
        .from('community_threads')
        .select('id, channel_id, title, author_name, created_at')
        .eq('school_id', schoolId)
        .eq('is_hidden', false)
        .order('created_at', { ascending: false })
        .limit(50),
      client.data
        .from('announcements')
        .select('*')
        .eq('school_id', schoolId)
        .order('is_pinned', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(20),
      client.data
        .from('polls')
        .select('id, question, status, total_votes, created_at')
        .eq('school_id', schoolId)
        .order('created_at', { ascending: false }),
      client.data
        .from('events')
        .select('*')
        .eq('school_id', schoolId)
        .gte('starts_at', nowIso)
        .order('starts_at', { ascending: true })
        .limit(20),
    ]);

  const channels = (channelsRes.data ?? []) as Pick<CommunityChannel, 'id' | 'slug'>[];
  const clubsChannelId = channels.find((c) => c.slug === 'clubs')?.id;
  const threads = (threadsRes.data ?? []) as Pick<
    CommunityThread,
    'id' | 'channel_id' | 'title' | 'author_name' | 'created_at'
  >[];
  const announcements = (announcementsRes.data ?? []) as Announcement[];
  const polls = (pollsRes.data ?? []) as Pick<
    Poll,
    'id' | 'question' | 'status' | 'total_votes' | 'created_at'
  >[];
  const events = (eventsRes.data ?? []) as SchoolEvent[];

  let myGrievancesCount = 0;
  if (params.role === 'student' || params.canAccessGrievances) {
    const grRes = await listGrievancesForRole({
      role: params.role,
      canAccessGrievances: params.canAccessGrievances,
      userId: params.userId,
      schoolId,
      useDemoFallback: false,
    });
    if (!grRes.error) {
      myGrievancesCount = grRes.data.length;
    }
  }

  let sessionsCount = 0;
  if (params.role === 'counsellor' || params.role === 'principal') {
    const sessRes = await client.data
      .from('support_sessions')
      .select('id')
      .eq('school_id', schoolId)
      .eq('status', 'scheduled');
    sessionsCount = sessRes.data?.length ?? 0;
  }

  const recentActivities: RecentActivityEntry[] = [
    ...announcements.slice(0, 3).map((a) => ({
      id: `ann-${a.id}`,
      kind: 'announcement' as const,
      title: a.title,
      subtitle: `Notice (${a.category}) · ${a.author_name}`,
      createdAt: a.created_at,
    })),
    ...threads.slice(0, 3).map((t) => ({
      id: `thr-${t.id}`,
      kind: 'thread' as const,
      title: t.title,
      subtitle: `Community thread · ${t.author_name}`,
      createdAt: t.created_at,
    })),
    ...polls.slice(0, 2).map((p) => ({
      id: `poll-${p.id}`,
      kind: 'poll' as const,
      title: p.question,
      subtitle: `Poll · ${p.total_votes} votes`,
      createdAt: p.created_at,
    })),
    ...events.slice(0, 2).map((e) => ({
      id: `evt-${e.id}`,
      kind: 'event' as const,
      title: e.title,
      subtitle: `Event · ${e.rsvp_count} RSVPs`,
      createdAt: e.created_at,
    })),
  ]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 5);

  return {
    channelsCount: channels.length,
    discussionsCount: threads.length,
    clubThreadsCount: clubsChannelId
      ? threads.filter((t) => t.channel_id === clubsChannelId).length
      : 0,
    activePollsCount: polls.filter((p) => p.status === 'active').length,
    pollVotesCount: polls.reduce((acc, p) => acc + (p.total_votes ?? 0), 0),
    noticesReadCount: announcements.reduce((acc, a) => acc + (a.read_count ?? 0), 0),
    eventRsvpsCount: events.reduce((acc, e) => acc + (e.rsvp_count ?? 0), 0),
    myGrievancesCount,
    sessionsCount,
    recentAnnouncements: announcements.slice(0, 3),
    upcomingEvents: events.slice(0, 3),
    recentActivities,
    platformSchoolsCount: params.isSuperAdmin ? 1 : 0,
    platformActiveUsersCount: 0,
  };
}

/**
 * Counts non-hidden community threads created within the last `daysBack` days for a school.
 */
export async function getWeeklyCommunityPostCount(
  schoolId: string,
  daysBack = 7,
): Promise<ServiceResult<number>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const safeDays = Math.max(1, Math.trunc(daysBack));
  const cutoffIso = new Date(Date.now() - safeDays * 86_400_000).toISOString();

  const { count, error } = await client.data
    .from('community_threads')
    .select('id', { count: 'exact', head: true })
    .eq('school_id', schoolId)
    .eq('is_hidden', false)
    .gte('created_at', cutoffIso);

  if (error) {
    return fail(error.message, error.code);
  }

  return ok(count ?? 0);
}
