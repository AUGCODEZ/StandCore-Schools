import type {
  RedeemInviteResult,
  SchoolInviteCode,
  SchoolInvitePreview,
} from '../types/database';
import { fail, ok, requireSupabaseClient, type ServiceResult } from './base';

export type InviteExpiryPreset = '24h' | '7d' | '30d';

export type InviteComputedStatus = 'active' | 'expired' | 'full' | 'revoked';

export interface CreateSchoolInviteInput {
  schoolId: string;
  schoolCode?: string | null;
  label: string;
  gradeLevel?: string;
  section?: string;
  maxUses: number;
  expiryPreset: InviteExpiryPreset;
  createdBy: string;
}

const INVITE_CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function deriveInvitePrefix(schoolCode?: string | null): string {
  const raw = (schoolCode ?? '')
    .toUpperCase()
    .replace(/^SCH[-_]?/, '')
    .replace(/[^A-Z0-9]/g, '');

  if (raw.length >= 3) {
    return raw.slice(0, 3);
  }
  return (raw + 'STD').slice(0, 3);
}

/**
 * Generates an 8-character uppercase alphanumeric classroom join code (e.g., SPS-8B49).
 */
export function generateRandomClassInviteCode(schoolCode?: string | null): string {
  const prefix = deriveInvitePrefix(schoolCode);
  let suffix = '';
  const bytes = new Uint8Array(4);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
    for (let i = 0; i < 4; i += 1) {
      suffix += INVITE_CHARSET[bytes[i] % INVITE_CHARSET.length];
    }
  } else {
    for (let i = 0; i < 4; i += 1) {
      suffix += INVITE_CHARSET[Math.floor(Math.random() * INVITE_CHARSET.length)];
    }
  }
  return `${prefix}-${suffix}`;
}

export function normalizeInviteCodeInput(value: string): string {
  return value.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 16);
}

export function isValidInviteCodeFormat(code: string): boolean {
  const normalized = normalizeInviteCodeInput(code);
  return (
    normalized.length >= 8 &&
    normalized.length <= 16 &&
    /^[A-Z0-9][A-Z0-9-]{6,14}[A-Z0-9]$/.test(normalized)
  );
}

export function computeInviteExpiryIso(
  preset: InviteExpiryPreset,
  now = new Date(),
): string {
  const hours = preset === '24h' ? 24 : preset === '7d' ? 24 * 7 : 24 * 30;
  return new Date(now.getTime() + hours * 3600 * 1000).toISOString();
}

export function getInviteComputedStatus(
  invite: Pick<SchoolInviteCode, 'is_active' | 'expires_at' | 'used_count' | 'max_uses'>,
  now = new Date(),
): InviteComputedStatus {
  if (!invite.is_active) return 'revoked';
  const exp = new Date(invite.expires_at);
  if (!Number.isNaN(exp.getTime()) && now.getTime() >= exp.getTime()) {
    return 'expired';
  }
  if (invite.used_count >= invite.max_uses) return 'full';
  return 'active';
}

export const DEFAULT_PUBLIC_APP_URL = 'https://standcoreai.vercel.app';

function isLoopbackHostname(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase();
  return lower === 'localhost' || lower === '127.0.0.1' || lower === '[::1]';
}

export function resolvePublicAppUrl(
  locationLike?: { origin?: string; hostname?: string } | null,
  publicAppUrlOverride?: string,
): string {
  const envUrl = (
    publicAppUrlOverride ??
    ((import.meta as { env?: Record<string, string | undefined> }).env?.VITE_PUBLIC_APP_URL ??
      '')
  )
    .trim()
    .replace(/\/+$/, '');
  if (envUrl) return envUrl;

  const loc =
    locationLike !== undefined
      ? locationLike
      : typeof window !== 'undefined'
        ? window.location
        : null;

  if (loc?.origin) {
    let hostname = loc.hostname ?? '';
    if (!hostname) {
      try {
        hostname = new URL(loc.origin).hostname;
      } catch {
        hostname = '';
      }
    }
    if (hostname && !isLoopbackHostname(hostname)) {
      return loc.origin.replace(/\/+$/, '');
    }
  }

  return DEFAULT_PUBLIC_APP_URL;
}

export function buildInviteJoinUrl(code: string, origin?: string): string {
  const normalized = normalizeInviteCodeInput(code);
  const baseOrigin = origin
    ? resolvePublicAppUrl({ origin })
    : resolvePublicAppUrl();
  return `${baseOrigin}/register?invite=${encodeURIComponent(normalized)}`;
}

export async function listSchoolInviteCodes(
  schoolId: string,
): Promise<ServiceResult<SchoolInviteCode[]>> {
  if (!schoolId) {
    return fail('School ID is required.', 'VALIDATION_ERROR');
  }

  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data
    .from('school_invite_codes')
    .select('*')
    .eq('school_id', schoolId)
    .order('created_at', { ascending: false });

  if (error) {
    return fail(error.message, error.code);
  }

  return ok(data ?? []);
}

export async function createSchoolInviteCode(
  input: CreateSchoolInviteInput,
): Promise<ServiceResult<SchoolInviteCode>> {
  const label = input.label.trim();
  if (label.length < 2 || label.length > 120) {
    return fail('Class label must be between 2 and 120 characters.', 'VALIDATION_ERROR');
  }

  const maxUses = Math.floor(Number(input.maxUses));
  if (!Number.isFinite(maxUses) || maxUses < 1 || maxUses > 500) {
    return fail('Max uses must be between 1 and 500 students.', 'VALIDATION_ERROR');
  }

  if (!input.schoolId || !input.createdBy) {
    return fail('School and creator context are required.', 'VALIDATION_ERROR');
  }

  const client = requireSupabaseClient();
  if (client.error) return client;

  const expiresAt = computeInviteExpiryIso(input.expiryPreset);
  const gradeLevel = input.gradeLevel?.trim() || null;
  const section = input.section?.trim() || null;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const code = generateRandomClassInviteCode(input.schoolCode);
    const { data, error } = await client.data
      .from('school_invite_codes')
      .insert({
        school_id: input.schoolId,
        code,
        label,
        grade_level: gradeLevel,
        section,
        assigned_role: 'student',
        max_uses: maxUses,
        expires_at: expiresAt,
        is_active: true,
        created_by: input.createdBy,
      })
      .select()
      .single();

    if (!error && data) {
      return ok(data);
    }

    if (error?.code === '23505') {
      continue;
    }

    return fail(error?.message ?? 'Unable to generate class join code.', error?.code);
  }

  return fail('Could not generate a unique class join code. Please try again.', 'CONFLICT');
}

export async function revokeSchoolInviteCode(
  inviteId: string,
  schoolId: string,
): Promise<ServiceResult<SchoolInviteCode>> {
  if (!inviteId || !schoolId) {
    return fail('Invite ID and school ID are required.', 'VALIDATION_ERROR');
  }

  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data
    .from('school_invite_codes')
    .update({ is_active: false })
    .eq('id', inviteId)
    .eq('school_id', schoolId)
    .select()
    .single();

  if (error || !data) {
    return fail(error?.message ?? 'Unable to revoke class join code.', error?.code);
  }

  return ok(data);
}

export async function previewSchoolInviteCode(
  code: string,
): Promise<ServiceResult<SchoolInvitePreview>> {
  const normalized = normalizeInviteCodeInput(code);
  if (!normalized) {
    return fail('Enter a class join code.', 'VALIDATION_ERROR');
  }

  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data.rpc('preview_school_invite_code', {
    p_code: normalized,
  });

  if (error || !data) {
    return fail(
      error?.message ?? 'Invalid or expired class join code.',
      error?.code ?? 'INVITE_INVALID',
    );
  }

  return ok(data);
}

export async function redeemSchoolInviteCode(
  code: string,
): Promise<ServiceResult<RedeemInviteResult>> {
  const normalized = normalizeInviteCodeInput(code);
  if (!normalized) {
    return fail('Class join code is required.', 'VALIDATION_ERROR');
  }

  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data.rpc('redeem_school_invite_code', {
    p_code: normalized,
  });

  if (error || !data) {
    return fail(
      error?.message ?? 'Unable to redeem class join code.',
      error?.code ?? 'INVITE_REDEEM_FAILED',
    );
  }

  return ok(data);
}
