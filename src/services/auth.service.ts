import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js';
import { setRememberSessionPreference } from '../lib/supabase';
import type { Profile, SchoolInvitePreview } from '../types/database';
import {
  extractEdgeFunctionError,
  fail,
  ok,
  requireSupabaseClient,
  type ServiceResult,
} from './base';
import {
  normalizeInviteCodeInput,
  previewSchoolInviteCode,
  redeemSchoolInviteCode,
} from './inviteCode.service';
import { getCurrentUserProfile } from './profiles.service';
import { getSchoolById } from './schools.service';

export const DEFAULT_DEMO_SCHOOL_CODE = 'SCH-TEST';

export type SelfServeRole = 'student';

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

export interface SignUpCredentials {
  fullName: string;
  email: string;
  password: string;
  role?: SelfServeRole;
  schoolCode?: string;
  inviteCode?: string;
  rememberSession?: boolean;
}

export interface SignUpResult {
  user: User;
  session: Session | null;
  needsEmailConfirmation: boolean;
  schoolCodeUsed: string;
  invitePreview?: SchoolInvitePreview | null;
}

const GENERIC_CREDENTIALS_ERROR =
  'Invalid credentials. Check your email or User ID, School ID, and password.';

export function isEmailFormat(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

/**
 * Signs in a user with email + password (School ID optional) or school-issued User ID + School ID.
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

  // Route through Edge Function only for non-email school User IDs (e.g., STU-001),
  // which always require a School ID. Email sign-ins authenticate directly via Supabase Auth
  // with School ID optional (supporting both regular users and school-less super admins).
  if (!isEmailFormat(userIdentifier)) {
    if (!schoolCode) {
      return fail(
        'School ID is required when signing in with a school-issued User ID.',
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
      const parsed = await extractEdgeFunctionError(error, GENERIC_CREDENTIALS_ERROR);
      if (parsed.status === 403) {
        return fail(parsed.message, parsed.code ?? 'SCHOOL_SUSPENDED');
      }
      if (parsed.status === 404 || error.name === 'FunctionsFetchError') {
        return fail(
          'School User ID login requires the school-auth-login service. Sign in with your email address instead.',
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
        'This email address is not confirmed yet. Check your inbox or confirm the account before signing in.',
        'EMAIL_NOT_CONFIRMED',
      );
    }
    return fail(GENERIC_CREDENTIALS_ERROR, 'INVALID_CREDENTIALS');
  }

  // Optional post-auth tenant verification when caller explicitly typed a School ID.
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

/**
 * Self-serve registration is strictly restricted to student accounts.
 * School Code defaults to the active demo campus when omitted.
 * Teacher and staff roles are provisioned separately by school Principals/Administrators.
 */
export async function signUp(
  credentials: SignUpCredentials,
): Promise<ServiceResult<SignUpResult>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const fullName = credentials.fullName.trim();
  const normalizedEmail = credentials.email.trim().toLowerCase();
  const normalizedInviteCode = credentials.inviteCode
    ? normalizeInviteCodeInput(credentials.inviteCode)
    : '';
  const rawSchoolCode = (credentials.schoolCode ?? '').trim();
  let effectiveSchoolCode = rawSchoolCode || DEFAULT_DEMO_SCHOOL_CODE;
  let invitePreview: SchoolInvitePreview | null = null;
  const safeRole: SelfServeRole = 'student';

  if (fullName.length < 2) {
    return fail('Please enter your full name.', 'VALIDATION_ERROR');
  }
  if (!isEmailFormat(normalizedEmail)) {
    return fail('Please enter a valid email address.', 'VALIDATION_ERROR');
  }

  const passwordError = validatePasswordStrength(credentials.password);
  if (passwordError) {
    return fail(passwordError, 'VALIDATION_ERROR');
  }

  if (normalizedInviteCode) {
    const previewRes = await previewSchoolInviteCode(normalizedInviteCode);
    if (previewRes.error) {
      return fail(previewRes.error.message, previewRes.error.code);
    }
    invitePreview = previewRes.data;
    effectiveSchoolCode = previewRes.data.school_code;
  }

  setRememberSessionPreference(credentials.rememberSession ?? true);

  const emailRedirectTo =
    typeof window !== 'undefined' ? `${window.location.origin}/login` : undefined;

  const { data, error } = await client.data.auth.signUp({
    email: normalizedEmail,
    password: credentials.password,
    options: {
      emailRedirectTo,
      data: {
        full_name: fullName,
        role: safeRole,
        school_code: effectiveSchoolCode,
        ...(normalizedInviteCode ? { invite_code: normalizedInviteCode } : {}),
      },
    },
  });

  if (error) {
    const lowerMsg = error.message.toLowerCase();
    if (lowerMsg.includes('class join code')) {
      return fail(error.message, 'INVALID_INVITE_CODE');
    }
    if (
      lowerMsg.includes('invalid school code') ||
      lowerMsg.includes('database error saving new user')
    ) {
      return fail(
        `Invalid School Code "${effectiveSchoolCode}". Verify your School ID or leave it blank to join the demo school (${DEFAULT_DEMO_SCHOOL_CODE}).`,
        'INVALID_SCHOOL_CODE',
      );
    }
    if (lowerMsg.includes('already registered') || lowerMsg.includes('already exists')) {
      return fail(
        'An account with this email already exists. Try signing in or resetting your password.',
        'ALREADY_REGISTERED',
      );
    }
    if (error.status === 429 || lowerMsg.includes('rate limit')) {
      return fail(
        'Too many signup attempts right now. Please wait a minute and try again.',
        'RATE_LIMITED',
      );
    }
    return fail(error.message || 'Unable to create account right now.', error.code);
  }

  if (!data.user) {
    return fail('Unable to create account. Please try again.', 'SIGNUP_FAILED');
  }

  // Supabase returns an empty identities array when signing up with an already-confirmed email.
  if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    return fail(
      'An account with this email already exists. Try signing in or resetting your password.',
      'ALREADY_REGISTERED',
    );
  }

  if (normalizedInviteCode && data.session) {
    await redeemSchoolInviteCode(normalizedInviteCode);
  }

  return ok({
    user: data.user,
    session: data.session ?? null,
    needsEmailConfirmation: !data.session,
    schoolCodeUsed: effectiveSchoolCode,
    invitePreview,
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
