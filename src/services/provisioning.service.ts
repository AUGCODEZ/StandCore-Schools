import type { Profile, UserRole } from '../types/database';
import {
  extractEdgeFunctionError,
  fail,
  ok,
  requireSupabaseClient,
  type ServiceResult,
} from './base';

export interface ProvisionUserInput {
  email: string;
  temporaryPassword: string;
  fullName: string;
  schoolUserId?: string;
  role: Exclude<UserRole, 'super_admin'> | 'super_admin';
  schoolId?: string;
  canAccessGrievances?: boolean;
}

export interface BulkOnboardingCandidate {
  email: string;
  fullName: string;
  schoolUserId?: string;
  role: 'student' | 'teacher' | 'counsellor';
  className?: string;
  section?: string;
  rollNumber?: string;
}

export interface BulkOnboardingValidationResult {
  validRows: BulkOnboardingCandidate[];
  errors: Array<{ rowNumber: number; message: string }>;
}

/**
 * Provisions a school-authorized account via the server-side Edge Function.
 * Auth user creation and role/school assignment are enforced server-side.
 */
export async function provisionSchoolAccount(
  input: ProvisionUserInput,
): Promise<ServiceResult<Profile>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data.functions.invoke<{
    profile?: Profile;
    error?: string;
  }>('admin-provision-user', {
    body: {
      email: input.email.trim().toLowerCase(),
      temporaryPassword: input.temporaryPassword,
      fullName: input.fullName.trim(),
      schoolUserId: input.schoolUserId?.trim() || undefined,
      role: input.role,
      schoolId: input.schoolId,
      canAccessGrievances: Boolean(input.canAccessGrievances),
    },
  });

  if (error) {
    if (error.name === 'FunctionsFetchError') {
      return fail(
        'Provisioning service is unavailable. Verify the admin-provision-user Edge Function is deployed.',
        'PROVISIONING_UNAVAILABLE',
      );
    }
    const parsed = await extractEdgeFunctionError(
      error,
      'Unable to provision account. Please review the form inputs and try again.',
    );
    if (parsed.status === 404) {
      return fail(
        'Provisioning service is unavailable. Verify the admin-provision-user Edge Function is deployed.',
        'PROVISIONING_UNAVAILABLE',
      );
    }
    return fail(parsed.message, parsed.code ?? 'PROVISIONING_FAILED');
  }

  if (data?.error || !data?.profile) {
    return fail(data?.error ?? 'Unable to provision account.', 'PROVISIONING_FAILED');
  }

  return ok(data.profile);
}

/**
 * Prepares CSV rows for future bulk school onboarding workflows.
 * Restricts client-side CSV parsing to non-administrative onboarding roles.
 */
export function validateCsvOnboardingRows(
  rows: Array<Record<string, string>>,
): BulkOnboardingValidationResult {
  const validRows: BulkOnboardingCandidate[] = [];
  const errors: Array<{ rowNumber: number; message: string }> = [];

  rows.forEach((raw, index) => {
    const rowNumber = index + 1;
    const email = (raw.email ?? '').trim().toLowerCase();
    const fullName = (raw.full_name ?? raw.fullName ?? '').trim();
    const role = (raw.role ?? 'student').trim().toLowerCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.push({ rowNumber, message: 'Invalid email address.' });
      return;
    }
    if (!fullName) {
      errors.push({ rowNumber, message: 'Full name is required.' });
      return;
    }
    if (role !== 'student' && role !== 'teacher' && role !== 'counsellor') {
      errors.push({
        rowNumber,
        message: 'Bulk onboarding only supports student, teacher, or counsellor roles.',
      });
      return;
    }

    validRows.push({
      email,
      fullName,
      schoolUserId: raw.school_user_id?.trim() || undefined,
      role,
      className: raw.class_name?.trim() || undefined,
      section: raw.section?.trim() || undefined,
      rollNumber: raw.roll_number?.trim() || undefined,
    });
  });

  return { validRows, errors };
}
