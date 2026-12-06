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
