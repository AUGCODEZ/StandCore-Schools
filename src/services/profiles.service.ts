import type {
  AccountStatus,
  Profile,
  ProfileUpdate,
  UserRole,
} from '../types/database';
import { fail, requireSupabaseClient, toServiceResult, type ServiceResult } from './base';

export interface SelfProfileUpdate {
  full_name: string;
}

export interface SchoolUserAdminUpdate {
  full_name?: string;
  school_user_id?: string | null;
  role?: Exclude<UserRole, 'super_admin'>;
  account_status?: AccountStatus;
  can_access_grievances?: boolean;
}

export async function getCurrentUserProfile(): Promise<ServiceResult<Profile>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data: authData, error: authError } = await client.data.auth.getUser();
  if (authError) {
    return fail(authError.message, authError.code);
  }
  if (!authData.user) {
    return fail('No authenticated user session.', 'UNAUTHENTICATED');
  }

  const { data, error } = await client.data
    .from('profiles')
    .select('*')
    .eq('id', authData.user.id)
    .maybeSingle();

  return toServiceResult(data, error, 'Profile not found.');
}

export async function getProfileById(profileId: string): Promise<ServiceResult<Profile>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data
    .from('profiles')
    .select('*')
    .eq('id', profileId)
    .maybeSingle();

  return toServiceResult(data, error, 'Profile not found.');
}

export async function listSchoolProfiles(
  schoolId: string,
  roleFilter?: UserRole,
): Promise<ServiceResult<Profile[]>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  let query = client.data
    .from('profiles')
    .select('*')
    .eq('school_id', schoolId)
    .order('full_name', { ascending: true });

  if (roleFilter) {
    query = query.eq('role', roleFilter);
  }

  const { data, error } = await query;
  return toServiceResult(data, error);
}

/**
 * Allows the authenticated user to update only non-privileged personal fields.
 * Role, school_id, email, and account_status are protected by RLS and DB triggers.
 */
export async function updateOwnProfile(
  updates: SelfProfileUpdate,
): Promise<ServiceResult<Profile>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data: authData, error: authError } = await client.data.auth.getUser();
  if (authError) {
    return fail(authError.message, authError.code);
  }
  if (!authData.user) {
    return fail('No authenticated user session.', 'UNAUTHENTICATED');
  }

  const payload: ProfileUpdate = {
    full_name: updates.full_name.trim(),
  };

  const { data, error } = await client.data
    .from('profiles')
    .update(payload)
    .eq('id', authData.user.id)
    .select('*')
    .single();

  return toServiceResult(data, error);
}

export async function updateSchoolUserProfile(
  profileId: string,
  schoolId: string,
  updates: SchoolUserAdminUpdate,
): Promise<ServiceResult<Profile>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const payload: ProfileUpdate = {
    ...(updates.full_name !== undefined ? { full_name: updates.full_name.trim() } : {}),
    ...(updates.school_user_id !== undefined
      ? { school_user_id: updates.school_user_id }
      : {}),
    ...(updates.role !== undefined ? { role: updates.role } : {}),
    ...(updates.account_status !== undefined
      ? { account_status: updates.account_status }
      : {}),
    ...(updates.can_access_grievances !== undefined
      ? { can_access_grievances: updates.can_access_grievances }
      : {}),
  };

  const { data, error } = await client.data
    .from('profiles')
    .update(payload)
    .eq('id', profileId)
    .eq('school_id', schoolId)
    .select('*')
    .single();

  return toServiceResult(data, error);
}
