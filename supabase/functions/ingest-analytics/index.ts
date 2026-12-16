// StandCore Schools — Platform Insights Validated Analytics Ingestion Edge Function
// Validates event payloads, derives authenticated tenant identity server-side,
// excludes Super Admin visits, hashes session tokens with a daily server salt (HMAC-SHA256),
// persists anonymized events via service_role, and emits a sanitized Realtime broadcast signal.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const MAX_PAYLOAD_BYTES = 1024;
const SESSION_TOKEN_REGEX = /^[a-zA-Z0-9-]{16,64}$/;
const ROUTE_PATH_REGEX = /^\/[a-z0-9\-_/]*$/;
const MAX_ROUTE_LENGTH = 120;

const ALLOWED_EVENT_TYPES = new Set([
  'page_view',
  'session_start',
  'community_thread_created',
  'community_reply_created',
  'support_toggled',
  'relay_ai_interaction',
  'grievance_submitted',
  'signup_completed',
  'login_completed',
  'guest_demo_session',
]);

const ALLOWED_DEVICE_TYPES = new Set(['desktop', 'mobile', 'tablet']);

const BOT_UA_REGEX =
  /bot|crawl|spider|slurp|mediapartners|bingpreview|facebookexternalhit|whatsapp|telegrambot|slackbot|discordbot|curl\/|wget\/|python-requests|go-http-client|headlesschrome|lighthouse|uptimerobot|pingdom|ahrefs|semrush|mj12bot|bytespider|petalbot/i;

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_EVENTS = 30;
const DEDUP_WINDOW_MS = 3_000;
const MAX_MEMORY_ENTRIES = 2_000;

const rateLimitBuckets = new Map<string, number[]>();
const recentEventDedup = new Map<string, number>();

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function normalizeRoutePath(rawRoute: unknown): string | null {
  if (typeof rawRoute !== 'string') return null;

  const trimmed = rawRoute.trim();
  if (!trimmed || trimmed.includes('://')) return null;

  // Strip fragment (#...) and query (?...) strictly before normalization.
  const withoutHash = trimmed.split('#')[0] ?? '';
  const pathnameOnly = (withoutHash.split('?')[0] ?? '').trim().toLowerCase();
  if (!pathnameOnly.startsWith('/')) return null;

  const collapsed = pathnameOnly.replace(/\/+/g, '/');
  const normalized =
    collapsed.length > 1 ? collapsed.replace(/\/+$/, '') || '/' : collapsed;

  if (normalized.length < 1 || normalized.length > MAX_ROUTE_LENGTH) {
    return null;
  }

  return ROUTE_PATH_REGEX.test(normalized) ? normalized : null;
}

async function computeDailySessionHash(
  dailySecret: string,
  clientSessionToken: string,
): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(dailySecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(clientSessionToken),
  );
  return Array.from(new Uint8Array(signature))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function sweepInMemoryCaches(now: number): void {
  if (rateLimitBuckets.size > MAX_MEMORY_ENTRIES) {
    const cutoff = now - RATE_LIMIT_WINDOW_MS;
    for (const [key, timestamps] of rateLimitBuckets.entries()) {
      const fresh = timestamps.filter((t) => t > cutoff);
      if (fresh.length === 0) {
        rateLimitBuckets.delete(key);
      } else {
        rateLimitBuckets.set(key, fresh);
      }
    }
  }

  if (recentEventDedup.size > MAX_MEMORY_ENTRIES) {
    const dedupCutoff = now - DEDUP_WINDOW_MS;
    for (const [key, ts] of recentEventDedup.entries()) {
      if (ts <= dedupCutoff) {
        recentEventDedup.delete(key);
      }
    }
  }
}

function checkRateLimitAndDedup(
  sessionHash: string,
  eventType: string,
  routePath: string,
): 'allow' | 'rate_limited' | 'deduplicated' {
  const now = Date.now();
  sweepInMemoryCaches(now);

  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  const existing = (rateLimitBuckets.get(sessionHash) ?? []).filter(
    (ts) => ts > cutoff,
  );
  if (existing.length >= RATE_LIMIT_MAX_EVENTS) {
    rateLimitBuckets.set(sessionHash, existing);
    return 'rate_limited';
  }

  const dedupKey = `${sessionHash}:${eventType}:${routePath}`;
  const previousTs = recentEventDedup.get(dedupKey);
  if (previousTs !== undefined && now - previousTs < DEDUP_WINDOW_MS) {
    return 'deduplicated';
  }

  existing.push(now);
  rateLimitBuckets.set(sessionHash, existing);
  recentEventDedup.set(dedupKey, now);
  return 'allow';
}

async function emitSanitizedBroadcast(
  supabaseUrl: string,
  serviceRoleKey: string,
): Promise<void> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1500);
  try {
    const res = await fetch(`${supabaseUrl}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messages: [
          {
            topic: 'platform-insights:updates',
            event: 'analytics_ingested',
            payload: { ts: new Date().toISOString() },
            private: false,
          },
        ],
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      console.warn('Platform insights broadcast returned status:', res.status);
    }
  } catch (err) {
    console.warn(
      'Platform insights broadcast warning:',
      err instanceof Error ? err.message : 'unknown error',
    );
  } finally {
    clearTimeout(timeout);
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405);
  }

  const contentLengthHeader = req.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredBytes = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(declaredBytes) && declaredBytes > MAX_PAYLOAD_BYTES) {
      return jsonResponse({ error: 'Payload exceeds 1024 byte limit.' }, 413);
    }
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return jsonResponse({ error: 'Supabase environment not configured.' }, 500);
  }

  let rawBytes: Uint8Array;
  try {
    rawBytes = new Uint8Array(await req.arrayBuffer());
  } catch {
    return jsonResponse({ error: 'Unable to read request payload.' }, 400);
  }

  if (rawBytes.byteLength === 0 || rawBytes.byteLength > MAX_PAYLOAD_BYTES) {
    return jsonResponse(
      {
        error:
          rawBytes.byteLength === 0
            ? 'Empty request payload.'
            : 'Payload exceeds 1024 byte limit.',
      },
      rawBytes.byteLength === 0 ? 400 : 413,
    );
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(new TextDecoder().decode(rawBytes));
  } catch {
    return jsonResponse({ error: 'Malformed JSON payload.' }, 400);
  }

  if (typeof parsedBody !== 'object' || parsedBody === null || Array.isArray(parsedBody)) {
    return jsonResponse({ error: 'JSON object payload required.' }, 400);
  }

  // Extract only explicitly allowlisted fields; ignore any client-supplied school_id,
  // user_role, or is_super_admin fields to prevent identity spoofing.
  const payloadRecord = parsedBody as Record<string, unknown>;
  const clientSessionToken =
    typeof payloadRecord.client_session_token === 'string'
      ? payloadRecord.client_session_token.trim()
      : '';
  const eventType =
    typeof payloadRecord.event_type === 'string'
      ? payloadRecord.event_type.trim()
      : '';
  const deviceType =
    typeof payloadRecord.device_type === 'string'
      ? payloadRecord.device_type.trim()
      : '';
  const routePath = normalizeRoutePath(payloadRecord.route_path);
  const isReturning = payloadRecord.is_returning === true;

  if (!SESSION_TOKEN_REGEX.test(clientSessionToken)) {
    return jsonResponse({ error: 'Invalid client_session_token.' }, 400);
  }

  if (!ALLOWED_EVENT_TYPES.has(eventType)) {
    return jsonResponse({ error: 'Invalid event_type.' }, 400);
  }

  if (!ALLOWED_DEVICE_TYPES.has(deviceType)) {
    return jsonResponse({ error: 'Invalid device_type.' }, 400);
  }

  if (!routePath) {
    return jsonResponse({ error: 'Invalid route_path.' }, 400);
  }

  const userAgent = req.headers.get('user-agent') ?? '';
  if (BOT_UA_REGEX.test(userAgent)) {
    return jsonResponse({ accepted: false, reason: 'ignored' }, 202);
  }

  const utcDate = new Date().toISOString().slice(0, 10);
  const configuredSalt = Deno.env.get('ANALYTICS_HASH_SALT')?.trim();
  const dailySecret = configuredSalt
    ? `${configuredSalt}:${utcDate}`
    : `${serviceRoleKey}:platform-insights:${utcDate}`;

  const sessionHash = await computeDailySessionHash(
    dailySecret,
    clientSessionToken,
  );

  const guardDecision = checkRateLimitAndDedup(sessionHash, eventType, routePath);
  if (guardDecision === 'rate_limited') {
    return jsonResponse({ error: 'Analytics rate limit exceeded.' }, 429);
  }
  if (guardDecision === 'deduplicated') {
    return jsonResponse({ accepted: false, reason: 'deduplicated' }, 202);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Derive authenticated tenant & role strictly from verified JWT + profiles lookup.
  let derivedSchoolId: string | null = null;
  let derivedUserRole: string | null = null;

  const authHeader = req.headers.get('Authorization') ?? '';
  const bearerMatch = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  const jwt = bearerMatch?.[1]?.trim();

  if (jwt) {
    try {
      const callerClient = createClient(supabaseUrl, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: authData, error: authError } = await callerClient.auth.getUser(jwt);

      if (!authError && authData.user?.id) {
        const { data: profile, error: profileError } = await adminClient
          .from('profiles')
          .select('school_id, role, account_status, is_super_admin')
          .eq('id', authData.user.id)
          .maybeSingle();

        if (!profileError && profile) {
          if (profile.is_super_admin === true) {
            return jsonResponse(
              { accepted: false, reason: 'excluded_super_admin' },
              202,
            );
          }

          if (profile.account_status === 'active') {
            derivedSchoolId = profile.school_id ?? null;
            derivedUserRole = profile.role ?? null;
          }
        }
      }
    } catch {
      derivedSchoolId = null;
      derivedUserRole = null;
    }
  }

  const { error: insertError } = await adminClient
    .from('site_analytics_events')
    .insert({
      session_hash: sessionHash,
      school_id: derivedSchoolId,
      user_role: derivedUserRole,
      route_path: routePath,
      event_type: eventType,
      device_type: deviceType,
      is_returning: isReturning,
    });

  if (insertError) {
    return jsonResponse({ error: 'Failed to record analytics event.' }, 500);
  }

  await emitSanitizedBroadcast(supabaseUrl, serviceRoleKey);

  return jsonResponse({ accepted: true }, 201);
});
