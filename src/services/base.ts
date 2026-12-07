import type { PostgrestError } from '@supabase/supabase-js';
import { supabase, type TypedSupabaseClient } from '../lib/supabase';

export interface ServiceError {
  message: string;
  code?: string;
  details?: string;
}

export type ServiceResult<T> =
  | { data: T; error: null }
  | { data: null; error: ServiceError };

export function ok<T>(data: T): ServiceResult<T> {
  return { data, error: null };
}

export function fail<T = never>(
  message: string,
  code?: string,
  details?: string,
): ServiceResult<T> {
  return {
    data: null,
    error: { message, code, details },
  };
}

export function requireSupabaseClient(): ServiceResult<TypedSupabaseClient> {
  if (!supabase) {
    return fail(
      'Supabase client is not configured. Check VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
      'SUPABASE_UNCONFIGURED',
    );
  }
  return ok(supabase);
}

export interface ParsedEdgeFunctionError {
  message: string;
  code?: string;
  status?: number;
}

const GENERIC_EDGE_ERROR_RE = /edge function returned a non-2xx status code/i;

function normalizeEdgeErrorMessage(raw: string): string {
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  if (
    lower.includes('already been registered') ||
    lower.includes('already registered') ||
    lower.includes('user already exists')
  ) {
    return 'An account with this email already exists.';
  }
  if (lower.includes('duplicate key') && lower.includes('school_user_id')) {
    return 'This School User ID is already assigned in the target school.';
  }
  return trimmed;
}

/**
 * Extracts structured JSON error details from Supabase Edge Function error.context
 * instead of surfacing the generic "Edge Function returned a non-2xx status code" wrapper.
 */
export async function extractEdgeFunctionError(
  error: unknown,
  fallbackMessage: string,
): Promise<ParsedEdgeFunctionError> {
  const errObj = (error ?? {}) as {
    name?: string;
    message?: string;
    context?: unknown;
  };
  const ctx = errObj.context as
    | {
        status?: number;
        error?: unknown;
        message?: unknown;
        code?: unknown;
        clone?: () => { text?: () => Promise<string>; json?: () => Promise<unknown> };
        text?: () => Promise<string>;
        json?: () => Promise<unknown>;
      }
    | string
    | undefined;

  const status =
    typeof ctx === 'object' && ctx !== null && typeof ctx.status === 'number'
      ? ctx.status
      : undefined;
  let extractedMessage = '';
  let extractedCode: string | undefined;

  if (typeof ctx === 'string') {
    try {
      const parsed = JSON.parse(ctx) as {
        error?: unknown;
        message?: unknown;
        code?: unknown;
      };
      if (typeof parsed.error === 'string') extractedMessage = parsed.error;
      else if (typeof parsed.message === 'string') extractedMessage = parsed.message;
      if (typeof parsed.code === 'string') extractedCode = parsed.code;
    } catch {
      extractedMessage = ctx;
    }
  } else if (ctx && typeof ctx === 'object') {
    if (typeof ctx.error === 'string') {
      extractedMessage = ctx.error;
    } else if (typeof ctx.message === 'string') {
      extractedMessage = ctx.message;
    }
    if (typeof ctx.code === 'string') {
      extractedCode = ctx.code;
    }

    if (!extractedMessage) {
      const responseLike = typeof ctx.clone === 'function' ? ctx.clone() : ctx;
      try {
        if (typeof responseLike.text === 'function') {
          const rawText = (await responseLike.text()).trim();
          if (rawText) {
            try {
              const parsed = JSON.parse(rawText) as {
                error?: unknown;
                message?: unknown;
                msg?: unknown;
                code?: unknown;
              };
              if (typeof parsed.error === 'string') extractedMessage = parsed.error;
              else if (typeof parsed.message === 'string') extractedMessage = parsed.message;
              else if (typeof parsed.msg === 'string') extractedMessage = parsed.msg;
              if (!extractedCode && typeof parsed.code === 'string') {
                extractedCode = parsed.code;
              }
            } catch {
              extractedMessage = rawText;
            }
          }
        } else if (typeof responseLike.json === 'function') {
          const parsed = (await responseLike.json()) as {
            error?: unknown;
            message?: unknown;
            msg?: unknown;
            code?: unknown;
          } | null;
          if (parsed && typeof parsed === 'object') {
            if (typeof parsed.error === 'string') extractedMessage = parsed.error;
            else if (typeof parsed.message === 'string') extractedMessage = parsed.message;
            else if (typeof parsed.msg === 'string') extractedMessage = parsed.msg;
            if (!extractedCode && typeof parsed.code === 'string') {
              extractedCode = parsed.code;
            }
          }
        }
      } catch {
        // Ignore unreadable or non-JSON bodies cleanly.
      }
    }
  }

  const rawErrorMsg = typeof errObj.message === 'string' ? errObj.message.trim() : '';
  const candidate =
    extractedMessage.trim() ||
    (rawErrorMsg && !GENERIC_EDGE_ERROR_RE.test(rawErrorMsg) ? rawErrorMsg : '') ||
    fallbackMessage;

  return {
    message: normalizeEdgeErrorMessage(candidate),
    code: extractedCode,
    status,
  };
}

export function toServiceResult<T>(
  data: T | null,
  error: PostgrestError | null,
  missingDataMessage = 'No matching record found.',
): ServiceResult<T> {
  if (error) {
    return fail(error.message, error.code, error.details);
  }
  if (data === null) {
    return fail(missingDataMessage, 'NOT_FOUND');
  }
  return ok(data);
}
