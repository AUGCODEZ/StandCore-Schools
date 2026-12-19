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

interface SendPushRequestPayload {
  user_id?: string;
  title?: string;
  body?: string;
  url?: string;
  tag?: string;
  type?: string;
  table?: string;
  record?: Record<string, unknown>;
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

function extractDispatchInput(payload: SendPushRequestPayload): {
  userId: string;
  title: string;
  body: string;
  url: string;
  tag: string;
} | null {
  // Support Supabase Database Webhook envelopes (`{ type, table, record }`)
  if (payload.record && typeof payload.record === 'object') {
    const rec = payload.record;
    const candidateUserId =
      typeof rec.user_id === 'string'
        ? rec.user_id
        : typeof rec.recipient_id === 'string'
          ? rec.recipient_id
          : typeof rec.author_id === 'string'
            ? rec.author_id
            : '';

    if (!candidateUserId.trim()) return null;

    const rawTitle =
      typeof rec.title === 'string' && rec.title.trim()
        ? rec.title.trim()
        : 'StandCore Schools Update';
    const rawBody =
      typeof rec.body === 'string' && rec.body.trim()
        ? rec.body.trim()
        : typeof rec.message === 'string' && rec.message.trim()
          ? rec.message.trim()
          : 'Open StandCore Schools to view the latest update.';

    return {
      userId: candidateUserId.trim(),
      title: rawTitle.slice(0, 120),
      body: rawBody.slice(0, 240),
      url: sanitizeInternalUrl(rec.url),
      tag:
        typeof payload.table === 'string' && payload.table.trim()
          ? `standcore-${payload.table.trim()}`
          : 'standcore-alert',
    };
  }

  const userId = typeof payload.user_id === 'string' ? payload.user_id.trim() : '';
  const title = typeof payload.title === 'string' ? payload.title.trim() : '';
  const body = typeof payload.body === 'string' ? payload.body.trim() : '';

  if (!userId || !title || !body) {
    return null;
  }

  return {
    userId,
    title: title.slice(0, 120),
    body: body.slice(0, 240),
    url: sanitizeInternalUrl(payload.url),
    tag:
      typeof payload.tag === 'string' && payload.tag.trim()
        ? payload.tag.trim().slice(0, 64)
        : 'standcore-alert',
  };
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

  const dispatchInput = extractDispatchInput(parsedBody);
  if (!dispatchInput) {
    return jsonResponse(
      { error: 'Missing required push fields (user_id, title, body).' },
      400,
    );
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: subscriptions, error: queryError } = await adminClient
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .eq('user_id', dispatchInput.userId);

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
