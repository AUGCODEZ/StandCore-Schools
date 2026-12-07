import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js';
import {
  setRememberSessionPreference,
  useSchoolAuthEdgeFunction,
} from '../lib/supabase';
import type { Profile } from '../types/database';
import { fail, ok, requireSupabaseClient, type ServiceResult } from './base';
import { getCurrentUserProfile } from './profiles.service';
import { getSchoolById } from './schools.service';

export interface SignInCredentials {
  schoolCode: string;
  userIdentifier: string;
  password: string;
  rememberSession: boolean;
}

export interface SignInResult {
  session: Session;
  user: User;
}

const GENERIC_CREDENTIALS_ERROR =
  'Invalid school credentials. Check your School ID, User ID, and password.';

function isEmailFormat(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

/**
 * Signs in a user with school-issued credentials or school email.
 * Never performs unauthenticated table lookups or leaks account enumeration.
 */
export async function signIn(
  credentials: SignInCredentials,
): Promise<ServiceResult<SignInResult>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const schoolCode = credentials.schoolCode.trim();
  const userIdentifier = credentials.userIdentifier.trim();
  const password = credentials.password;

  if (!userIdentifier || !password) {
    return fail('Please enter your user identifier and password.', 'VALIDATION_ERROR');
  }

  setRememberSessionPreference(credentials.rememberSession);

  // Route through Edge Function when schoolCode is supplied or a non-email User ID is used.
  // Allows Platform Super Admins (school_id IS NULL) to authenticate via email without a school code.
  if (
    (useSchoolAuthEdgeFunction && schoolCode.length > 0) ||
    !isEmailFormat(userIdentifier)
  ) {
    if (!schoolCode) {
      return fail(
        'School ID is required when signing in with a school-issued user ID.',
        'VALIDATION_ERROR',
      );
    }

    const { data, error } = await client.data.functions.invoke<{
      access_token?: string;
      refresh_token?: string;
      error?: string;
    }>('school-auth-login', {
      body: {
        schoolCode,
        userIdentifier,
        password,
      },
    });

    if (error) {
      const status = (error as { context?: { status?: number } }).context?.status;
      if (status === 404 || error.name === 'FunctionsFetchError') {
        return fail(
          'School User ID login requires deploying the school-auth-login Edge Function. Please sign in with your school email address instead.',
          'EDGE_FUNCTION_UNAVAILABLE',
        );
      }
      return fail(GENERIC_CREDENTIALS_ERROR, 'INVALID_CREDENTIALS');
    }

    if (!data?.access_token || !data?.refresh_token) {
      return fail(GENERIC_CREDENTIALS_ERROR, 'INVALID_CREDENTIALS');
    }

    const { data: sessionData, error: setSessionError } =
      await client.data.auth.setSession({
        access_token: data.access_token,
        refresh_token: data.refresh_token,
      });

    if (setSessionError || !sessionData.session || !sessionData.user) {
      return fail(GENERIC_CREDENTIALS_ERROR, 'INVALID_CREDENTIALS');
    }

    return ok({
      session: sessionData.session,
      user: sessionData.user,
    });
  }

  // Standard email + password sign-in via Supabase Auth.
  const { data: authData, error: authError } =
    await client.data.auth.signInWithPassword({
      email: userIdentifier.toLowerCase(),
      password,
    });

  if (authError || !authData.session || !authData.user) {
    if (authError?.message?.toLowerCase().includes('email not confirmed')) {
      return fail(
        'This email address is not confirmed yet. Check your inbox or confirm the user in Supabase Authentication.',
        'EMAIL_NOT_CONFIRMED',
      );
    }
    return fail(GENERIC_CREDENTIALS_ERROR, 'INVALID_CREDENTIALS');
  }

  // Post-auth tenant verification using only the authenticated user's own RLS-scoped profile.
  if (schoolCode) {
    const profileResult = await getCurrentUserProfile();
    if (!profileResult.error) {
      const profile = profileResult.data;
      if (profile.role !== 'super_admin' && profile.school_id) {
        const schoolResult = await getSchoolById(profile.school_id);
        const expectedCode = schoolResult.error
          ? null
          : schoolResult.data.school_code.toLowerCase();

        if (expectedCode && expectedCode !== schoolCode.toLowerCase()) {
          await client.data.auth.signOut();
          return fail(GENERIC_CREDENTIALS_ERROR, 'INVALID_CREDENTIALS');
        }
      }
    }
  }

  return ok({
    session: authData.session,
    user: authData.user,
  });
}

export async function signOut(): Promise<ServiceResult<null>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const { error } = await client.data.auth.signOut();
  if (error) {
    return fail(error.message, error.code);
  }
  return ok(null);
}

export async function getCurrentSession(): Promise<ServiceResult<Session | null>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data.auth.getSession();
  if (error) {
    return fail(error.message, error.code);
  }
  return ok(data.session);
}

export async function getCurrentUser(): Promise<ServiceResult<User | null>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data.auth.getUser();
  if (error) {
    return fail(error.message, error.code);
  }
  return ok(data.user);
}

export { getCurrentUserProfile };

export async function refreshSession(): Promise<ServiceResult<Session | null>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data.auth.refreshSession();
  if (error) {
    return fail(error.message, error.code);
  }
  return ok(data.session);
}

/**
 * Initiates Supabase Auth password recovery.
 * Never exposes whether an arbitrary email address exists.
 */
export async function requestPasswordReset(
  email: string,
  redirectTo?: string,
): Promise<ServiceResult<null>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const normalizedEmail = email.trim().toLowerCase();
  if (!isEmailFormat(normalizedEmail)) {
    return fail('Please enter a valid school email address.', 'VALIDATION_ERROR');
  }

  const targetRedirect =
    redirectTo ??
    (typeof window !== 'undefined'
      ? `${window.location.origin}/reset-password`
      : undefined);

  const { error } = await client.data.auth.resetPasswordForEmail(normalizedEmail, {
    redirectTo: targetRedirect,
  });

  // Rate limit or transport errors may surface generically; never disclose account existence.
  if (error && error.status === 429) {
    return fail(
      'Too many recovery requests. Please wait a few minutes before trying again.',
      'RATE_LIMITED',
    );
  }

  return ok(null);
}

export function validatePasswordStrength(password: string): string | null {
  if (password.length < 10) {
    return 'Password must be at least 10 characters long.';
  }
  if (!/[A-Z]/.test(password)) {
    return 'Password must include at least one uppercase letter.';
  }
  if (!/[a-z]/.test(password)) {
    return 'Password must include at least one lowercase letter.';
  }
  if (!/\d/.test(password)) {
    return 'Password must include at least one number.';
  }
  return null;
}

export async function updatePassword(newPassword: string): Promise<ServiceResult<User>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const validationError = validatePasswordStrength(newPassword);
  if (validationError) {
    return fail(validationError, 'VALIDATION_ERROR');
  }

  const { data, error } = await client.data.auth.updateUser({
    password: newPassword,
  });

  if (error || !data.user) {
    return fail(
      error?.message ?? 'Unable to update password. Your recovery link may have expired.',
      error?.code,
    );
  }

  return ok(data.user);
}

export function listenToAuthChanges(
  callback: (event: AuthChangeEvent, session: Session | null) => void,
): () => void {
  const client = requireSupabaseClient();
  if (client.error) {
    return () => {};
  }

  const {
    data: { subscription },
  } = client.data.auth.onAuthStateChange(callback);

  return () => {
    subscription.unsubscribe();
  };
}

export type { Profile };
