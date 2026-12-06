import {
  createClient,
  type SupabaseClient,
  type SupportedStorage,
} from '@supabase/supabase-js';
import type { Database } from '../types/database';

const rawUrl = import.meta.env.VITE_SUPABASE_URL?.trim() ?? '';
const rawAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? '';

export const useSchoolAuthEdgeFunction =
  import.meta.env.VITE_USE_SCHOOL_AUTH_EDGE === 'true';

const REMEMBER_SESSION_KEY = 'standcore-schools-remember-session';

export function getRememberSessionPreference(): boolean {
  if (typeof window === 'undefined') {
    return true;
  }
  try {
    return window.localStorage.getItem(REMEMBER_SESSION_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function setRememberSessionPreference(remember: boolean): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(REMEMBER_SESSION_KEY, remember ? 'true' : 'false');
  } catch {
    // Ignore storage access errors in restricted environments.
  }
}

/**
 * Routes Supabase Auth session persistence to localStorage when "Remember session"
 * is enabled, or sessionStorage when disabled.
 */
const dynamicAuthStorage: SupportedStorage = {
  getItem(key: string): string | null {
    if (typeof window === 'undefined') {
      return null;
    }
    try {
      const preferLocal = getRememberSessionPreference();
      const primary = preferLocal ? window.localStorage : window.sessionStorage;
      const secondary = preferLocal ? window.sessionStorage : window.localStorage;
      return primary.getItem(key) ?? secondary.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key: string, value: string): void {
    if (typeof window === 'undefined') {
      return;
    }
    try {
      const preferLocal = getRememberSessionPreference();
      if (preferLocal) {
        window.localStorage.setItem(key, value);
        window.sessionStorage.removeItem(key);
      } else {
        window.sessionStorage.setItem(key, value);
        window.localStorage.removeItem(key);
      }
    } catch {
      // Ignore storage access errors in restricted environments.
    }
  },
  removeItem(key: string): void {
    if (typeof window === 'undefined') {
      return;
    }
    try {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
    } catch {
      // Ignore storage access errors in restricted environments.
    }
  },
};

function normalizeSupabaseUrl(value: string): string | null {
  if (!value) {
    return null;
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export const supabaseUrl = normalizeSupabaseUrl(rawUrl);
export const supabaseAnonKey = rawAnonKey || null;
export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export type TypedSupabaseClient = SupabaseClient<Database>;

export const supabase: TypedSupabaseClient | null =
  supabaseUrl && supabaseAnonKey
    ? createClient<Database>(supabaseUrl, supabaseAnonKey, {
        auth: {
          storage: dynamicAuthStorage,
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      })
    : null;

export type SupabaseConnectionState =
  | 'unconfigured'
  | 'checking'
  | 'connected'
  | 'unreachable';

export interface SupabaseCheckResult {
  state: Exclude<SupabaseConnectionState, 'checking'>;
  detail: string;
}

const HEALTH_CHECK_TIMEOUT_MS = 5000;

/**
 * Verifies whether the configured Supabase project endpoint is reachable
 * without requiring any database tables to exist yet.
 */
export async function checkSupabaseConnection(
  externalSignal?: AbortSignal,
): Promise<SupabaseCheckResult> {
  if (!supabaseUrl || !supabaseAnonKey) {
    const missing: string[] = [];
    if (!supabaseUrl) missing.push('VITE_SUPABASE_URL');
    if (!supabaseAnonKey) missing.push('VITE_SUPABASE_ANON_KEY');
    return {
      state: 'unconfigured',
      detail: `Set ${missing.join(' and ')} in .env.local`,
    };
  }

  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(
    () => controller.abort(),
    HEALTH_CHECK_TIMEOUT_MS,
  );

  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/health`, {
      method: 'GET',
      headers: {
        apikey: supabaseAnonKey,
      },
      signal: controller.signal,
    });

    if (response.ok) {
      return {
        state: 'connected',
        detail: 'Supabase endpoint reachable',
      };
    }

    if (response.status === 401 || response.status === 403) {
      return {
        state: 'unreachable',
        detail: `API key rejected (HTTP ${response.status})`,
      };
    }

    return {
      state: 'unreachable',
      detail: `Unexpected response (HTTP ${response.status})`,
    };
  } catch (error) {
    if (externalSignal?.aborted) {
      throw error;
    }
    if (error instanceof DOMException && error.name === 'AbortError') {
      return {
        state: 'unreachable',
        detail: 'Connection timed out',
      };
    }
    return {
      state: 'unreachable',
      detail: 'Network error reaching Supabase',
    };
  } finally {
    globalThis.clearTimeout(timeoutId);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}
