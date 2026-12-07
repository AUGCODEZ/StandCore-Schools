import type {
  PlatformSchoolOverview,
  Profile,
  School,
  SchoolInsert,
  SchoolStatus,
  SchoolUpdate,
} from '../types/database';
import {
  fail,
  requireSupabaseClient,
  toServiceResult,
  type ServiceResult,
} from './base';
import {
  provisionSchoolAccount,
  type ProvisionUserInput,
} from './provisioning.service';

export type { PlatformSchoolOverview, ProvisionUserInput, SchoolStatus };

export interface OnboardSchoolInput {
  name: string;
  schoolCode: string;
  preferredLanguage?: string;
  status?: SchoolStatus;
  pilotEndsAt?: string | null;
}

export interface UpdateSchoolMetadataInput {
  name?: string;
  preferredLanguage?: string;
  status?: SchoolStatus;
  pilotEndsAt?: string | null;
}

export async function listSchools(): Promise<ServiceResult<School[]>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data
    .from('schools')
    .select('*')
    .order('created_at', { ascending: false });

  return toServiceResult(data, error);
}

/**
 * Fetches multi-tenant school metadata + aggregate role counts (students, teachers, staff)
 * and active academic year via SECURITY DEFINER RPC. Never exposes grievance rows or student PII.
 */
export async function getPlatformSchoolsOverview(): Promise<
  ServiceResult<PlatformSchoolOverview[]>
> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data.rpc('get_platform_schools_overview');
  return toServiceResult(data, error);
}

export async function getSchoolById(schoolId: string): Promise<ServiceResult<School>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data
    .from('schools')
    .select('*')
    .eq('id', schoolId)
    .maybeSingle();

  return toServiceResult(data, error, 'School not found.');
}

export async function getSchoolByCode(schoolCode: string): Promise<ServiceResult<School>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data
    .from('schools')
    .select('*')
    .eq('school_code', schoolCode.trim())
    .maybeSingle();

  return toServiceResult(data, error, 'School not found.');
}

export async function createSchool(
  input: SchoolInsert | OnboardSchoolInput,
): Promise<ServiceResult<School>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const normalizedName = input.name.trim();
  const normalizedCode = ('schoolCode' in input ? input.schoolCode : input.school_code)
    .trim()
    .toUpperCase();
  const preferredLanguage = (
    ('preferredLanguage' in input
      ? input.preferredLanguage
      : (input as SchoolInsert).preferred_language) ?? 'en'
  )
    .trim()
    .toLowerCase();
  const status: SchoolStatus = input.status ?? 'pilot';
  const pilotEndsAt =
    'pilotEndsAt' in input
      ? (input.pilotEndsAt ?? null)
      : ((input as SchoolInsert).pilot_ends_at ?? null);

  if (!normalizedName) {
    return fail('School name is required.', 'VALIDATION_ERROR');
  }
  if (!/^[A-Za-z0-9_-]{2,32}$/.test(normalizedCode)) {
    return fail(
      'School Code must be 2-32 characters (letters, numbers, hyphen, or underscore).',
      'VALIDATION_ERROR',
    );
  }
  if (!preferredLanguage) {
    return fail('Preferred language is required.', 'VALIDATION_ERROR');
  }

  const { data, error } = await client.data
    .from('schools')
    .insert({
      name: normalizedName,
      school_code: normalizedCode,
      preferred_language: preferredLanguage,
      status,
      pilot_ends_at: status === 'pilot' ? pilotEndsAt : null,
    })
    .select('*')
    .single();

  return toServiceResult(data, error);
}

export async function updateSchool(
  schoolId: string,
  updates: SchoolUpdate | UpdateSchoolMetadataInput,
): Promise<ServiceResult<School>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const payload: SchoolUpdate = {};

  if (updates.name !== undefined) {
    const trimmed = updates.name.trim();
    if (!trimmed) {
      return fail('School name cannot be blank.', 'VALIDATION_ERROR');
    }
    payload.name = trimmed;
  }

  const rawLang =
    'preferredLanguage' in updates
      ? updates.preferredLanguage
      : (updates as SchoolUpdate).preferred_language;
  if (rawLang !== undefined) {
    const trimmedLang = rawLang.trim().toLowerCase();
    if (!trimmedLang) {
      return fail('Preferred language cannot be blank.', 'VALIDATION_ERROR');
    }
    payload.preferred_language = trimmedLang;
  }

  if ('logo_url' in updates && updates.logo_url !== undefined) {
    payload.logo_url = updates.logo_url;
  }

  if (updates.status !== undefined) {
    payload.status = updates.status;
    if (updates.status !== 'pilot') {
      payload.pilot_ends_at = null;
    }
  }

  const rawPilot =
    'pilotEndsAt' in updates
      ? updates.pilotEndsAt
      : (updates as SchoolUpdate).pilot_ends_at;
  if (rawPilot !== undefined && payload.pilot_ends_at === undefined) {
    payload.pilot_ends_at = rawPilot;
  }

  const { data, error } = await client.data
    .from('schools')
    .update(payload)
    .eq('id', schoolId)
    .select('*')
    .single();

  return toServiceResult(data, error);
}

export async function setSchoolStatus(
  schoolId: string,
  status: SchoolStatus,
  pilotEndsAt?: string | null,
): Promise<ServiceResult<School>> {
  return updateSchool(schoolId, {
    status,
    pilotEndsAt: status === 'pilot' ? pilotEndsAt ?? null : null,
  });
}

/**
 * Provisions an initial Principal or Administrator for a school tenant
 * via admin-provision-user, surfacing structured Edge Function error messages.
 */
export async function provisionSchoolLeader(
  input: Omit<ProvisionUserInput, 'role' | 'schoolId'> & {
    schoolId: string;
    role: 'principal' | 'administrator';
  },
): Promise<ServiceResult<Profile>> {
  return provisionSchoolAccount(input);
}
