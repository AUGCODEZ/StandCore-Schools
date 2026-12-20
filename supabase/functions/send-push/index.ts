// StandCore Schools — Web Push Dispatch Edge Function
// Sends background Web Push notifications to a user's registered devices via VAPID
// and prunes expired/gone (404 / 410) endpoints from public.push_subscriptions.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-webhook-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type EventType = 'notice_created' | 'case_updated' | 'comment_added' | 'custom';

interface PushAction {
  action: string;
  title: string;
}

interface SendPushRequestPayload {
  user_id?: string;
  title?: string;
  body?: string;
  url?: string;
  tag?: string;
  event_type?: EventType;
  urgent?: boolean;
  actions?: PushAction[];
  type?: string;
  table?: string;
  schema?: string;
  record?: Record<string, unknown>;
  old_record?: Record<string, unknown> | null;
}

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function sanitizeInternalUrl(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string') return '/dashboard';
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return '/dashboard';
  }
  return trimmed.slice(0, 200);
}

function isQuietHoursIST(): boolean {
  const now = new Date();
  const istTime = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const minutes = istTime.getHours() * 60 + istTime.getMinutes();
  // 9:30 PM (1290) to 7:00 AM (420)
  return minutes >= 1290 || minutes < 420;
}

function resolveEventTypeFromPayload(payload: SendPushRequestPayload): EventType {
  const webhookType = typeof payload.type === 'string' ? payload.type.toUpperCase() : '';
  const tableName = typeof payload.table === 'string' ? payload.table : '';

  if (tableName === 'announcements' && webhookType === 'INSERT') {
    return 'notice_created';
  }
  if (tableName === 'grievances' && webhookType === 'UPDATE') {
    return 'case_updated';
  }
  if (tableName === 'community_replies' && webhookType === 'INSERT') {
    return 'comment_added';
  }

  return payload.event_type ?? 'custom';
}

function buildTemplate(
  eventType: EventType,
  data: Record<string, unknown>,
  fallbackTag: string,
): {
  title: string;
  body: string;
  url: string;
  tag: string;
  actions: PushAction[];
} {
  const id = typeof data.id === 'string' || typeof data.id === 'number' ? String(data.id) : '';

  switch (eventType) {
    case 'notice_created': {
      const category = typeof data.category === 'string' ? data.category.trim() : '';
      const noticeTitle =
        typeof data.title === 'string' && data.title.trim()
          ? data.title.trim()
          : 'A new bulletin has been posted on StandCore Schools.';

      return {
        title: category ? `New ${category} Notice` : 'New School Notice',
        body: noticeTitle.slice(0, 240),
        url: sanitizeInternalUrl('/announcements'),
        tag: `notice-${id || 'latest'}`,
        actions: [
          { action: 'open', title: 'View Notice' },
          { action: 'dismiss', title: 'Dismiss' },
        ],
      };
    }

    case 'case_updated': {
      const status = typeof data.status === 'string' ? data.status.trim() : '';
      const caseTitle =
        typeof data.title === 'string' && data.title.trim()
          ? data.title.trim()
          : 'Your submission';

      return {
        title: 'Case Status Updated',
        body: (status
          ? `${caseTitle} is now marked as ${status}.`
          : 'There is an update on your submitted case.'
        ).slice(0, 240),
        url: sanitizeInternalUrl('/grievances'),
        tag: `case-${id || 'update'}`,
        actions: [
          { action: 'open', title: 'View Update' },
          { action: 'dismiss', title: 'Dismiss' },
        ],
      };
    }

    case 'comment_added': {
      const threadId =
        typeof data.thread_id === 'string' || typeof data.thread_id === 'number'
          ? String(data.thread_id)
          : typeof data.post_id === 'string' || typeof data.post_id === 'number'
            ? String(data.post_id)
            : '';
      const preview =
        typeof data.preview === 'string' && data.preview.trim()
          ? data.preview.trim()
          : typeof data.body === 'string' && data.body.trim()
            ? data.body.trim()
            : 'Someone replied to your post on StandCore Schools.';

      return {
        title: 'New Reply',
        body: preview.slice(0, 240),
        url: sanitizeInternalUrl('/community'),
        tag: `reply-${threadId || 'thread'}`,
        actions: [
          { action: 'open', title: 'Open Thread' },
          { action: 'dismiss', title: 'Dismiss' },
        ],
      };
    }

    default: {
      const rawTitle =
        typeof data.title === 'string' && data.title.trim()
          ? data.title.trim()
          : 'StandCore Schools Update';
      const rawBody =
        typeof data.body === 'string' && data.body.trim()
          ? data.body.trim()
          : typeof data.message === 'string' && data.message.trim()
            ? data.message.trim()
            : 'Open StandCore Schools to view the latest update.';

      return {
        title: rawTitle.slice(0, 120),
        body: rawBody.slice(0, 240),
        url: sanitizeInternalUrl(data.url),
        tag: fallbackTag,
        actions: Array.isArray(data.actions)
          ? (data.actions as PushAction[])
          : [{ action: 'open', title: 'Open App' }],
      };
    }
  }
}

function buildMessagePayload(payload: SendPushRequestPayload): {
  title: string;
  body: string;
  url: string;
  tag: string;
  actions: PushAction[];
} | null {
  if (payload.record && typeof payload.record === 'object') {
    const fallbackTag =
      typeof payload.table === 'string' && payload.table.trim()
        ? `standcore-${payload.table.trim()}`
        : 'standcore-alert';

    const eventType = resolveEventTypeFromPayload(payload);
    return buildTemplate(eventType, payload.record, fallbackTag);
  }

  const title = typeof payload.title === 'string' ? payload.title.trim() : '';
  const body = typeof payload.body === 'string' ? payload.body.trim() : '';

  if (!title || !body) {
    return null;
  }

  const fallbackTag =
    typeof payload.tag === 'string' && payload.tag.trim()
      ? payload.tag.trim().slice(0, 64)
      : 'standcore-alert';

  return buildTemplate(
    payload.event_type ?? 'custom',
    {
      title,
      body,
      url: payload.url,
      actions: payload.actions,
    },
    fallbackTag,
  );
}

async function resolveTargetUserIds(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  adminClient: any,
  payload: SendPushRequestPayload,
): Promise<{ userIds: string[]; skipReason?: string }> {
  const webhookType = typeof payload.type === 'string' ? payload.type.toUpperCase() : '';
  const tableName = typeof payload.table === 'string' ? payload.table : '';
  const rec = payload.record && typeof payload.record === 'object' ? payload.record : null;

  if (tableName === 'announcements' && webhookType === 'INSERT' && rec) {
    const schoolId = typeof rec.school_id === 'string' ? rec.school_id.trim() : '';
    if (!schoolId) {
      return { userIds: [], skipReason: 'missing_school_id' };
    }

    const authorId = typeof rec.author_id === 'string' ? rec.author_id.trim() : '';
    const { data: schoolUsers, error } = await adminClient
      .from('profiles')
      .select('id')
      .eq('school_id', schoolId)
      .eq('account_status', 'active');

    if (error) {
      throw new Error(`Failed to resolve announcement recipients: ${error.message}`);
    }

    const userIds = ((schoolUsers ?? []) as Array<{ id: string }>)
      .map((row) => row.id)
      .filter((id) => Boolean(id) && id !== authorId);

    return { userIds };
  }

  if (tableName === 'community_replies' && webhookType === 'INSERT' && rec) {
    const threadId = typeof rec.thread_id === 'string' ? rec.thread_id.trim() : '';
    if (!threadId) {
      return { userIds: [], skipReason: 'missing_thread_id' };
    }

    const replyAuthorId = typeof rec.author_id === 'string' ? rec.author_id.trim() : '';
    const { data: parentThread, error } = await adminClient
      .from('community_threads')
      .select('author_id')
      .eq('id', threadId)
      .maybeSingle();

    if (error) {
      throw new Error(`Failed to resolve parent thread author: ${error.message}`);
    }

    const parentAuthorId =
      parentThread && typeof parentThread.author_id === 'string'
        ? parentThread.author_id.trim()
        : '';

    if (!parentAuthorId || parentAuthorId === replyAuthorId) {
      return { userIds: [], skipReason: 'no_recipient_or_self_reply' };
    }

    return { userIds: [parentAuthorId] };
  }

  if (tableName === 'grievances' && webhookType === 'UPDATE' && rec) {
    const oldStatus =
      payload.old_record && typeof payload.old_record === 'object'
        ? payload.old_record.status
        : undefined;
    if (oldStatus === rec.status) {
      return { userIds: [], skipReason: 'status_unchanged' };
    }

    const reporterId = typeof rec.reporter_id === 'string' ? rec.reporter_id.trim() : '';
    if (!reporterId) {
      return { userIds: [], skipReason: 'anonymous_reporter' };
    }

    return { userIds: [reporterId] };
  }

  const explicitUserId =
    typeof payload.user_id === 'string' && payload.user_id.trim()
      ? payload.user_id.trim()
      : rec && typeof rec.user_id === 'string' && rec.user_id.trim()
        ? rec.user_id.trim()
        : rec && typeof rec.recipient_id === 'string' && rec.recipient_id.trim()
          ? rec.recipient_id.trim()
          : '';

  return { userIds: explicitUserId ? [explicitUserId] : [] };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim() ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim() ?? '';
  const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY')?.trim() ?? '';
  const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY')?.trim() ?? '';
  const vapidSubject =
    Deno.env.get('VAPID_SUBJECT')?.trim() || 'mailto:alerts@standcore.school';
  const webhookSecret = Deno.env.get('PUSH_WEBHOOK_SECRET')?.trim() ?? '';

  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: 'Supabase service environment not configured.' }, 500);
  }

  if (!vapidPublicKey || !vapidPrivateKey) {
    return jsonResponse(
      { error: 'VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY secrets are required.' },
      500,
    );
  }

  // Authorize caller strictly via service_role Bearer token or configured webhook secret.
  const authHeader = req.headers.get('authorization') ?? '';
  const bearerToken = authHeader.replace(/^Bearer\s+/i, '').trim();
  const headerSecret = req.headers.get('x-webhook-secret')?.trim() ?? '';
  const isAuthorizedServiceRole = bearerToken === serviceRoleKey;
  const isAuthorizedWebhook =
    Boolean(webhookSecret) && headerSecret === webhookSecret;

  if (!isAuthorizedServiceRole && !isAuthorizedWebhook) {
    return jsonResponse({ error: 'Unauthorized push dispatch request.' }, 401);
  }

  let parsedBody: SendPushRequestPayload;
  try {
    parsedBody = (await req.json()) as SendPushRequestPayload;
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  if (!parsedBody.urgent && isQuietHoursIST()) {
    return jsonResponse({ skipped: true, reason: 'quiet_hours' }, 200);
  }

  const messagePayload = buildMessagePayload(parsedBody);
  if (!messagePayload) {
    return jsonResponse(
      { error: 'Missing required push fields (title, body, or valid record payload).' },
      400,
    );
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let targetUserIds: string[] = [];
  let skipReason: string | undefined;
  try {
    const resolved = await resolveTargetUserIds(adminClient, parsedBody);
    targetUserIds = resolved.userIds;
    skipReason = resolved.skipReason;
  } catch (resolveErr) {
    const detail = resolveErr instanceof Error ? resolveErr.message : 'Failed to resolve recipients';
    return jsonResponse({ error: detail }, 500);
  }

  if (targetUserIds.length === 0) {
    return jsonResponse({ sent: 0, skipped: true, ...(skipReason ? { reason: skipReason } : {}) }, 200);
  }

  const dispatchInput = {
    ...messagePayload,
  };

  const { data: subscriptions, error: queryError } = await adminClient
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .in('user_id', targetUserIds);

  if (queryError) {
    return jsonResponse({ error: 'Failed to load user push subscriptions.' }, 500);
  }

  if (!subscriptions || subscriptions.length === 0) {
    return jsonResponse({ sent: 0, pruned: 0, total: 0 }, 200);
  }

  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

  const notificationPayload = JSON.stringify({
    title: dispatchInput.title,
    body: dispatchInput.body,
    url: dispatchInput.url,
    tag: dispatchInput.tag,
    actions: dispatchInput.actions,
  });

  let sentCount = 0;
  const expiredIds: string[] = [];

  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          notificationPayload,
        );
        sentCount += 1;
      } catch (err) {
        const statusCode =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          expiredIds.push(sub.id);
        }
      }
    }),
  );

  let prunedCount = 0;
  if (expiredIds.length > 0) {
    const { error: deleteError } = await adminClient
      .from('push_subscriptions')
      .delete()
      .in('id', expiredIds);
    if (!deleteError) {
      prunedCount = expiredIds.length;
    }
  }

  return jsonResponse(
    {
      sent: sentCount,
      pruned: prunedCount,
      total: subscriptions.length,
    },
    200,
  );
});