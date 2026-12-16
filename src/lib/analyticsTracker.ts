import { supabase, supabaseAnonKey, supabaseUrl } from './supabase';
import type {
  AnalyticsDeviceType,
  AnalyticsEventType,
} from '../types/database';

const STORAGE_KEY = 'standcore_analytics_session_v1';
export const RETURNING_BROWSER_STORAGE_KEY = 'sc_returning_browser';
const DEDUP_WINDOW_MS = 5000;

export const ANALYTICS_ALLOWED_EVENT_TYPES: ReadonlySet<AnalyticsEventType> =
  new Set<AnalyticsEventType>([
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

interface DailyAnalyticsSessionState {
  token: string;
  date: string;
  sessionStartSent: boolean;
  isReturning: boolean;
}

export interface SanitizedAnalyticsPayload {
  client_session_token: string;
  event_type: AnalyticsEventType;
  device_type: AnalyticsDeviceType;
  route_path: string;
  is_returning: boolean;
}

export interface TrackAnalyticsEventInput {
  eventType: AnalyticsEventType;
  routePath?: string;
  isSuperAdmin?: boolean;
}

const recentClientEventTimestamps = new Map<string, number>();

export function getAnalyticsUtcDateKey(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function generateDailySessionToken(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return `sc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function detectDeviceType(userAgent?: string): AnalyticsDeviceType {
  const ua =
    userAgent ??
    (typeof navigator !== 'undefined' ? navigator.userAgent : '');

  if (/(ipad|tablet|playbook|silk)|(android(?!.*mobile))/i.test(ua)) {
    return 'tablet';
  }
  if (
    /mobi|iphone|ipod|android|windows phone|blackberry|opera mini/i.test(ua)
  ) {
    return 'mobile';
  }
  return 'desktop';
}

export function normalizeAnalyticsRoutePath(rawRoute?: string): string {
  const candidate =
    typeof rawRoute === 'string'
      ? rawRoute.trim()
      : typeof window !== 'undefined'
        ? window.location.pathname
        : '/';

  if (!candidate || candidate.includes('://')) {
    return '/';
  }

  const withoutHash = candidate.split('#')[0] ?? '';
  const pathnameOnly = (withoutHash.split('?')[0] ?? '').trim().toLowerCase();
  if (!pathnameOnly.startsWith('/')) {
    return '/';
  }

  const collapsed = pathnameOnly.replace(/\/+/g, '/');
  const trimmed =
    collapsed.length > 1 ? collapsed.replace(/\/+$/, '') || '/' : collapsed;

  if (trimmed.length < 1 || trimmed.length > 120) {
    return '/';
  }

  return /^\/[a-z0-9\-_/]*$/.test(trimmed) ? trimmed : '/';
}

export function shouldSendAnalyticsEvent(
  eventType: AnalyticsEventType,
  normalizedRoutePath: string,
  nowMs: number = Date.now(),
  windowMs: number = DEDUP_WINDOW_MS,
): boolean {
  const key = `${eventType}:${normalizedRoutePath}`;
  const previous = recentClientEventTimestamps.get(key);
  if (previous !== undefined && nowMs - previous < windowMs) {
    return false;
  }
  recentClientEventTimestamps.set(key, nowMs);
  return true;
}

export function resetAnalyticsTrackerState(): void {
  recentClientEventTimestamps.clear();
}

export function buildSanitizedAnalyticsPayload(params: {
  clientSessionToken: string;
  eventType: AnalyticsEventType;
  deviceType: AnalyticsDeviceType;
  routePath: string;
  isReturning?: boolean;
}): SanitizedAnalyticsPayload {
  return {
    client_session_token: params.clientSessionToken,
    event_type: ANALYTICS_ALLOWED_EVENT_TYPES.has(params.eventType)
      ? params.eventType
      : 'page_view',
    device_type: params.deviceType,
    route_path: normalizeAnalyticsRoutePath(params.routePath),
    is_returning: params.isReturning === true,
  };
}

export function getOrRotateDailyAnalyticsSession(
  now: Date = new Date(),
  storage?: Pick<Storage, 'getItem' | 'setItem'>,
): DailyAnalyticsSessionState {
  const today = getAnalyticsUtcDateKey(now);
  const store =
    storage ??
    (typeof window !== 'undefined' ? window.localStorage : undefined);

  if (store) {
    try {
      const raw = store.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<DailyAnalyticsSessionState>;
        if (
          typeof parsed.token === 'string' &&
          /^[a-zA-Z0-9-]{16,64}$/.test(parsed.token) &&
          parsed.date === today
        ) {
          return {
            token: parsed.token,
            date: parsed.date,
            sessionStartSent: Boolean(parsed.sessionStartSent),
            isReturning: Boolean(parsed.isReturning),
          };
        }
      }
    } catch {
      // Regenerate fresh daily session token if storage read fails.
    }
  }

  let hasVisitedBefore = false;
  if (store) {
    try {
      hasVisitedBefore = store.getItem(RETURNING_BROWSER_STORAGE_KEY) === '1';
      store.setItem(RETURNING_BROWSER_STORAGE_KEY, '1');
    } catch {
      hasVisitedBefore = false;
    }
  }

  const freshState: DailyAnalyticsSessionState = {
    token: generateDailySessionToken(),
    date: today,
    sessionStartSent: false,
    isReturning: hasVisitedBefore,
  };

  if (store) {
    try {
      store.setItem(STORAGE_KEY, JSON.stringify(freshState));
    } catch {
      // Ignore storage write errors in restricted browsing contexts.
    }
  }

  return freshState;
}

function markDailySessionStartSent(
  state: DailyAnalyticsSessionState,
  storage?: Pick<Storage, 'setItem'>,
): void {
  const store =
    storage ??
    (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return;
  try {
    store.setItem(RETURNING_BROWSER_STORAGE_KEY, '1');
    store.setItem(
      STORAGE_KEY,
      JSON.stringify({
        token: state.token,
        date: state.date,
        sessionStartSent: true,
        isReturning: state.isReturning,
      }),
    );
  } catch {
    // Ignore storage write errors silently.
  }
}

async function postAnalyticsPayload(params: {
  clientSessionToken: string;
  eventType: AnalyticsEventType;
  deviceType: AnalyticsDeviceType;
  routePath: string;
  isReturning: boolean;
  bearerToken: string;
}): Promise<void> {
  if (!supabaseUrl || !supabaseAnonKey || typeof fetch !== 'function') {
    return;
  }

  try {
    await fetch(`${supabaseUrl}/functions/v1/ingest-analytics`, {
      method: 'POST',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${params.bearerToken}`,
      },
      body: JSON.stringify(
        buildSanitizedAnalyticsPayload({
          clientSessionToken: params.clientSessionToken,
          eventType: params.eventType,
          deviceType: params.deviceType,
          routePath: params.routePath,
          isReturning: params.isReturning,
        }),
      ),
    });
  } catch {
    // Never interrupt application workflows on telemetry failure.
  }
}

export async function trackAnalyticsEvent({
  eventType,
  routePath,
  isSuperAdmin = false,
}: TrackAnalyticsEventInput): Promise<void> {
  if (typeof window === 'undefined' || isSuperAdmin === true) {
    return;
  }
  if (!supabaseUrl || !supabaseAnonKey) {
    return;
  }
  if (!ANALYTICS_ALLOWED_EVENT_TYPES.has(eventType)) {
    return;
  }

  try {
    const normalizedRoute = normalizeAnalyticsRoutePath(routePath);
    if (!shouldSendAnalyticsEvent(eventType, normalizedRoute)) {
      return;
    }

    const sessionState = getOrRotateDailyAnalyticsSession();
    const deviceType = detectDeviceType();

    let bearerToken = supabaseAnonKey;
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      if (data.session?.access_token) {
        bearerToken = data.session.access_token;
      }
    }

    if (!sessionState.sessionStartSent && eventType === 'page_view') {
      markDailySessionStartSent(sessionState);
      if (shouldSendAnalyticsEvent('session_start', normalizedRoute)) {
        void postAnalyticsPayload({
          clientSessionToken: sessionState.token,
          eventType: 'session_start',
          deviceType,
          routePath: normalizedRoute,
          isReturning: sessionState.isReturning,
          bearerToken,
        });
      }
    }

    await postAnalyticsPayload({
      clientSessionToken: sessionState.token,
      eventType,
      deviceType,
      routePath: normalizedRoute,
      isReturning: sessionState.isReturning,
      bearerToken,
    });
  } catch {
    // Swallow all unexpected analytics errors cleanly.
  }
}
