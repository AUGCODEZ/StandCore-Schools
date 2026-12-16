import type {
  Grievance,
  GrievanceCategory,
  GrievanceHistoryEntry,
  GrievanceStatus,
  UserRole,
} from '../types/database';
import { fail, ok, requireSupabaseClient, type ServiceResult } from './base';
import { trackGrievanceSubmitted } from './analytics.service';

export interface GrievanceCategoryOption {
  value: GrievanceCategory;
  label: string;
  sensitive: boolean;
}

export const GRIEVANCE_CATEGORIES: readonly GrievanceCategoryOption[] = [
  {
    value: 'bullying_harassment',
    label: 'Bullying & Harassment',
    sensitive: true,
  },
  {
    value: 'school_facilities',
    label: 'School Facilities',
    sensitive: false,
  },
  {
    value: 'teacher_related',
    label: 'Teacher Related',
    sensitive: true,
  },
  {
    value: 'general_complaints',
    label: 'General Complaints',
    sensitive: false,
  },
  {
    value: 'academic_concerns',
    label: 'Academic Concerns',
    sensitive: false,
  },
  {
    value: 'unfair_treatment',
    label: 'Unfair Treatment',
    sensitive: false,
  },
  {
    value: 'transport_safety',
    label: 'Transport & Safety',
    sensitive: false,
  },
  {
    value: 'suggestions_improvements',
    label: 'Suggestions & Improvements',
    sensitive: false,
  },
];

export const GRIEVANCE_STATUS_OPTIONS: ReadonlyArray<{
  value: GrievanceStatus;
  label: string;
  badgeVariant: 'neutral' | 'amber' | 'emerald' | 'rose';
}> = [
  { value: 'submitted', label: 'Submitted', badgeVariant: 'neutral' },
  { value: 'in_progress', label: 'In Progress', badgeVariant: 'amber' },
  { value: 'resolved', label: 'Resolved', badgeVariant: 'emerald' },
  { value: 'invalid_closed', label: 'Invalid / Closed', badgeVariant: 'rose' },
];

export const VALID_GRIEVANCE_CATEGORIES = new Set<GrievanceCategory>(
  GRIEVANCE_CATEGORIES.map((c) => c.value),
);

export function isSensitiveGrievanceCategory(
  category: GrievanceCategory,
): boolean {
  return category === 'bullying_harassment' || category === 'teacher_related';
}

export function getGrievanceCategoryLabel(category: GrievanceCategory): string {
  return (
    GRIEVANCE_CATEGORIES.find((c) => c.value === category)?.label ?? category
  );
}

export function getGrievanceStatusMeta(status: GrievanceStatus) {
  return (
    GRIEVANCE_STATUS_OPTIONS.find((s) => s.value === status) ?? {
      value: status,
      label: status,
      badgeVariant: 'neutral' as const,
    }
  );
}

export function generateGrievanceTrackingCode(): string {
  const digits = Math.floor(1000 + Math.random() * 9000);
  return `SC-${digits}`;
}

function getOrCreateBrowserSalt(): string {
  const key = 'standcore_grievance_salt_v1';
  try {
    const existing = globalThis.localStorage?.getItem(key);
    if (existing && existing.length >= 16) return existing;
    const generated =
      typeof globalThis.crypto?.randomUUID === 'function'
        ? globalThis.crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
    globalThis.localStorage?.setItem(key, generated);
    return generated;
  } catch {
    return 'standcore-session-salt';
  }
}

/**
 * Generates a client-side SHA-256 reporter hash using Web Crypto API
 * (`crypto.subtle.digest`) scoped to user identity or browser salt.
 */
export async function computeReporterHash(params: {
  userId?: string | null;
  schoolId?: string | null;
}): Promise<string> {
  const seed = params.userId
    ? `standcore-v1:${params.userId}:${params.schoolId ?? 'default'}`
    : `standcore-v1:browser:${getOrCreateBrowserSalt()}`;

  if (globalThis.crypto?.subtle) {
    const bytes = new TextEncoder().encode(seed);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  // Fallback hex hash only if Web Crypto subtle is unavailable.
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash).toString(16).padStart(64, '0');
}

/**
 * Maps Relay AI draft category names or text cues into a valid `grievance_category` enum.
 */
export function mapRelayCategoryToGrievanceCategory(
  rawCategory: string,
  contextText = '',
): GrievanceCategory {
  if (VALID_GRIEVANCE_CATEGORIES.has(rawCategory as GrievanceCategory)) {
    return rawCategory as GrievanceCategory;
  }

  const combined = `${rawCategory} ${contextText}`.toLowerCase();
  if (/(bully|harass|threat|assault|intimidation|safety & conduct)/.test(combined)) {
    return 'bullying_harassment';
  }
  if (/(teacher|professor|instructor|faculty|lecturer)/.test(combined)) {
    return 'teacher_related';
  }
  if (/(bus|transport|crosswalk|route|driver|shuttle)/.test(combined)) {
    return 'transport_safety';
  }
  if (/(unfair|bias|discriminat|detention|penalty|grading appeal)/.test(combined)) {
    return 'unfair_treatment';
  }
  if (/(exam|syllabus|curriculum|homework|grade|class|academic|study)/.test(combined)) {
    return 'academic_concerns';
  }
  if (/(facility|facilities|ac|heater|projector|wifi|wi-fi|lab|room|washroom|toilet|roof|desk|it & access|operations)/.test(combined)) {
    return 'school_facilities';
  }
  if (/(suggest|improv|idea|feature|extend|student life)/.test(combined)) {
    return 'suggestions_improvements';
  }
  return 'general_complaints';
}

export interface GrievanceWithHistory {
  grievance: Grievance;
  history: GrievanceHistoryEntry[];
}

export interface SubmitGrievanceInput {
  title: string;
  category: GrievanceCategory;
  description: string;
  isAnonymous: boolean;
  schoolId?: string | null;
  academicYearId?: string | null;
  userId?: string | null;
  useDemoFallback?: boolean;
}

export interface SubmitGrievanceResponse {
  grievance: Grievance;
  trackingCode: string;
  historyEntry: GrievanceHistoryEntry;
  isDemo: boolean;
}

// ---------------------------------------------------------------------------
// Reactive Local Demo Store (Unauthenticated Preview Role Perspective Mode)
// ---------------------------------------------------------------------------

const DEMO_SCHOOL_ID = '00000000-0000-0000-0000-000000000099';
const DEMO_STUDENT_ID = '00000000-0000-0000-0000-000000000101';

let demoGrievances: Grievance[] = [
  {
    id: 'demo-grv-1',
    school_id: DEMO_SCHOOL_ID,
    academic_year_id: null,
    tracking_code: 'SC-2041',
    reporter_id: DEMO_STUDENT_ID,
    reporter_hash: 'demo-student-hash-1',
    is_anonymous: false,
    is_sensitive: false,
    category: 'school_facilities',
    title: 'Second-floor study hall projector flickers every 10 minutes',
    description:
      'During afternoon study sessions in Room 204, the HDMI port disconnects and projector overheats.',
    status: 'in_progress',
    assigned_to: null,
    duplicate_of: null,
    created_at: new Date(Date.now() - 86400_000 * 2).toISOString(),
    updated_at: new Date(Date.now() - 3600_000 * 6).toISOString(),
  },
  {
    id: 'demo-grv-2',
    school_id: DEMO_SCHOOL_ID,
    academic_year_id: null,
    tracking_code: 'SC-2048',
    reporter_id: null,
    reporter_hash: 'demo-student-hash-1',
    is_anonymous: true,
    is_sensitive: true,
    category: 'bullying_harassment',
    title: 'Repeated hallway intimidation near locker bay C',
    description:
      'Older students have been blocking access to the locker corridor after 4th period over the past week.',
    status: 'submitted',
    assigned_to: null,
    duplicate_of: null,
    created_at: new Date(Date.now() - 3600_000 * 14).toISOString(),
    updated_at: new Date(Date.now() - 3600_000 * 14).toISOString(),
  },
  {
    id: 'demo-grv-3',
    school_id: DEMO_SCHOOL_ID,
    academic_year_id: null,
    tracking_code: 'SC-1984',
    reporter_id: DEMO_STUDENT_ID,
    reporter_hash: 'demo-student-hash-1',
    is_anonymous: false,
    is_sensitive: false,
    category: 'transport_safety',
    title: 'Route 4 afternoon bus departs 5 minutes ahead of bell',
    description:
      'Students from the science wing lab miss Route 4 when dismissal runs slightly past 3:30 PM.',
    status: 'resolved',
    assigned_to: null,
    duplicate_of: null,
    created_at: new Date(Date.now() - 86400_000 * 5).toISOString(),
    updated_at: new Date(Date.now() - 86400_000).toISOString(),
  },
];

let demoHistory: GrievanceHistoryEntry[] = [
  {
    id: 'demo-hist-1a',
    grievance_id: 'demo-grv-1',
    changed_by: DEMO_STUDENT_ID,
    old_status: null,
    new_status: 'submitted',
    note: 'Submitted via StandCore intake',
    created_at: new Date(Date.now() - 86400_000 * 2).toISOString(),
  },
  {
    id: 'demo-hist-1b',
    grievance_id: 'demo-grv-1',
    changed_by: null,
    old_status: 'submitted',
    new_status: 'in_progress',
    note: 'Assigned to campus facilities for HDMI cable & fan inspection.',
    created_at: new Date(Date.now() - 3600_000 * 6).toISOString(),
  },
  {
    id: 'demo-hist-2a',
    grievance_id: 'demo-grv-2',
    changed_by: null,
    old_status: null,
    new_status: 'submitted',
    note: 'Submitted anonymously via StandCore intake',
    created_at: new Date(Date.now() - 3600_000 * 14).toISOString(),
  },
  {
    id: 'demo-hist-3a',
    grievance_id: 'demo-grv-3',
    changed_by: DEMO_STUDENT_ID,
    old_status: null,
    new_status: 'submitted',
    note: 'Submitted via StandCore intake',
    created_at: new Date(Date.now() - 86400_000 * 5).toISOString(),
  },
  {
    id: 'demo-hist-3b',
    grievance_id: 'demo-grv-3',
    changed_by: null,
    old_status: 'submitted',
    new_status: 'in_progress',
    note: 'Transport coordinator notified driver.',
    created_at: new Date(Date.now() - 86400_000 * 3).toISOString(),
  },
  {
    id: 'demo-hist-3c',
    grievance_id: 'demo-grv-3',
    changed_by: null,
    old_status: 'in_progress',
    new_status: 'resolved',
    note: 'Bus departure buffer moved to 3:38 PM starting Monday.',
    created_at: new Date(Date.now() - 86400_000).toISOString(),
  },
];

const demoListeners = new Set<() => void>();

export function subscribeDemoGrievances(listener: () => void): () => void {
  demoListeners.add(listener);
  return () => {
    demoListeners.delete(listener);
  };
}

function notifyDemoListeners() {
  for (const fn of demoListeners) {
    fn();
  }
}

/**
 * Inserts a new grievance (used identically by Intake Modal and Relay AI Draft Cards).
 */
export async function submitGrievance(
  input: SubmitGrievanceInput,
): Promise<ServiceResult<SubmitGrievanceResponse>> {
  const title = input.title.trim();
  const description = input.description.trim();

  if (title.length < 3 || title.length > 200) {
    return fail(
      'Title must be between 3 and 200 characters.',
      'VALIDATION_ERROR',
    );
  }
  if (description.length < 5 || description.length > 4000) {
    return fail(
      'Description must be between 5 and 4000 characters.',
      'VALIDATION_ERROR',
    );
  }
  if (!VALID_GRIEVANCE_CATEGORIES.has(input.category)) {
    return fail('Select a valid grievance category.', 'VALIDATION_ERROR');
  }

  const isSensitive = isSensitiveGrievanceCategory(input.category);
  const trackingCode = generateGrievanceTrackingCode();
  const reporterHash = await computeReporterHash({
    userId: input.userId,
    schoolId: input.schoolId,
  });

  if (input.useDemoFallback || !input.schoolId) {
    const now = new Date().toISOString();
    const id =
      typeof globalThis.crypto?.randomUUID === 'function'
        ? globalThis.crypto.randomUUID()
        : `demo-grv-${Date.now()}`;

    const grievance: Grievance = {
      id,
      school_id: DEMO_SCHOOL_ID,
      academic_year_id: input.academicYearId ?? null,
      tracking_code: trackingCode,
      reporter_id: input.isAnonymous ? null : (input.userId ?? DEMO_STUDENT_ID),
      reporter_hash: reporterHash,
      is_anonymous: input.isAnonymous,
      is_sensitive: isSensitive,
      category: input.category,
      title,
      description,
      status: 'submitted',
      assigned_to: null,
      duplicate_of: null,
      created_at: now,
      updated_at: now,
    };

    const historyEntry: GrievanceHistoryEntry = {
      id: `demo-hist-${Date.now()}`,
      grievance_id: id,
      changed_by: grievance.reporter_id,
      old_status: null,
      new_status: 'submitted',
      note: input.isAnonymous
        ? 'Submitted anonymously via StandCore intake'
        : 'Submitted via StandCore intake',
      created_at: now,
    };

    demoGrievances = [grievance, ...demoGrievances];
    demoHistory = [...demoHistory, historyEntry];
    notifyDemoListeners();

    return ok({
      grievance,
      trackingCode,
      historyEntry,
      isDemo: true,
    });
  }

  const client = requireSupabaseClient();
  if (client.error) return client;

  const id =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

  let resolvedTracking = trackingCode;
  let lastError: { message: string; code?: string } | null = null;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const now = new Date().toISOString();
    const { error } = await client.data.from('grievances').insert({
      id,
      school_id: input.schoolId,
      academic_year_id: input.academicYearId ?? null,
      tracking_code: resolvedTracking,
      reporter_id: input.isAnonymous ? null : (input.userId ?? null),
      reporter_hash: reporterHash,
      is_anonymous: input.isAnonymous,
      is_sensitive: isSensitive,
      category: input.category,
      title,
      description,
      status: 'submitted',
    });

    if (!error) {
      const grievance: Grievance = {
        id,
        school_id: input.schoolId,
        academic_year_id: input.academicYearId ?? null,
        tracking_code: resolvedTracking,
        reporter_id: input.isAnonymous ? null : (input.userId ?? null),
        reporter_hash: reporterHash,
        is_anonymous: input.isAnonymous,
        is_sensitive: isSensitive,
        category: input.category,
        title,
        description,
        status: 'submitted',
        assigned_to: null,
        duplicate_of: null,
        created_at: now,
        updated_at: now,
      };
      const historyEntry: GrievanceHistoryEntry = {
        id: `local-${id}`,
        grievance_id: id,
        changed_by: grievance.reporter_id,
        old_status: null,
        new_status: 'submitted',
        note: input.isAnonymous
          ? 'Submitted anonymously via StandCore intake'
          : 'Submitted via StandCore intake',
        created_at: now,
      };

      void trackGrievanceSubmitted();

      return ok({
        grievance,
        trackingCode: resolvedTracking,
        historyEntry,
        isDemo: false,
      });
    }

    lastError = { message: error.message, code: error.code };
    if (error.code === '23505') {
      resolvedTracking = generateGrievanceTrackingCode();
      continue;
    }
    break;
  }

  return fail(
    lastError?.message ?? 'Unable to submit grievance.',
    lastError?.code ?? 'GRIEVANCE_SUBMIT_ERROR',
  );
}

export async function listGrievancesForRole(params: {
  role: UserRole;
  canAccessGrievances: boolean;
  userId?: string | null;
  schoolId?: string | null;
  useDemoFallback?: boolean;
}): Promise<ServiceResult<GrievanceWithHistory[]>> {
  const { role, canAccessGrievances, userId, schoolId, useDemoFallback } = params;

  if (role === 'teacher' || role === 'super_admin') {
    return ok([]);
  }
  if (role !== 'student' && !canAccessGrievances) {
    return ok([]);
  }

  if (useDemoFallback || !schoolId) {
    const visibleGrievances = demoGrievances.filter((row) => {
      if (role === 'student') {
        return true;
      }
      if (role === 'administrator') {
        return !row.is_sensitive;
      }
      return true;
    });

    const result = visibleGrievances.map((grievance) => ({
      grievance,
      history: demoHistory
        .filter((h) => h.grievance_id === grievance.id)
        .sort((a, b) => a.created_at.localeCompare(b.created_at)),
    }));
    return ok(result);
  }

  const client = requireSupabaseClient();
  if (client.error) return client;

  if (role === 'student') {
    const reporterHash = await computeReporterHash({ userId, schoolId });
    const [grievancesRes, historyRes] = await Promise.all([
      client.data.rpc('get_student_grievances', {
        p_reporter_hash: reporterHash,
      }),
      client.data.rpc('get_student_grievance_history', {
        p_reporter_hash: reporterHash,
      }),
    ]);

    if (grievancesRes.error) {
      return fail(grievancesRes.error.message, grievancesRes.error.code);
    }

    const rows = grievancesRes.data ?? [];
    const historyRows = historyRes.data ?? [];

    return ok(
      rows.map((grievance) => ({
        grievance,
        history: historyRows.filter((h) => h.grievance_id === grievance.id),
      })),
    );
  }

  // Staff queue: administrator (non-sensitive only), principal & counsellor (all school rows)
  let query = client.data
    .from('grievances')
    .select('*')
    .eq('school_id', schoolId)
    .order('created_at', { ascending: false });

  if (role === 'administrator') {
    query = query.eq('is_sensitive', false);
  }

  const { data: grievances, error: listError } = await query;
  if (listError) {
    return fail(listError.message, listError.code);
  }

  const rows = grievances ?? [];
  if (rows.length === 0) {
    return ok([]);
  }

  const ids = rows.map((r) => r.id);
  const { data: historyRows, error: histError } = await client.data
    .from('grievance_history')
    .select('*')
    .in('grievance_id', ids)
    .order('created_at', { ascending: true });

  if (histError) {
    return fail(histError.message, histError.code);
  }

  return ok(
    rows.map((grievance) => ({
      grievance,
      history: (historyRows ?? []).filter((h) => h.grievance_id === grievance.id),
    })),
  );
}

export async function updateGrievanceStatus(params: {
  grievance: Grievance;
  nextStatus: GrievanceStatus;
  note: string;
  actorId?: string | null;
  useDemoFallback?: boolean;
}): Promise<ServiceResult<GrievanceWithHistory>> {
  const trimmedNote = params.note.trim();
  const isChangedStatus = params.nextStatus !== params.grievance.status;

  if (!isChangedStatus && !trimmedNote) {
    return fail(
      'Change the status or add a resolution note before saving.',
      'VALIDATION_ERROR',
    );
  }

  const now = new Date().toISOString();

  if (params.useDemoFallback) {
    const updatedGrievance: Grievance = {
      ...params.grievance,
      status: params.nextStatus,
      updated_at: now,
    };

    const newHistory: GrievanceHistoryEntry = {
      id: `demo-hist-${Date.now()}`,
      grievance_id: params.grievance.id,
      changed_by: params.actorId ?? null,
      old_status: params.grievance.status,
      new_status: params.nextStatus,
      note: trimmedNote || `Status updated to ${getGrievanceStatusMeta(params.nextStatus).label}`,
      created_at: now,
    };

    demoGrievances = demoGrievances.map((row) =>
      row.id === params.grievance.id ? updatedGrievance : row,
    );
    demoHistory = [...demoHistory, newHistory];
    notifyDemoListeners();

    return ok({
      grievance: updatedGrievance,
      history: demoHistory.filter((h) => h.grievance_id === params.grievance.id),
    });
  }

  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data: updatedRow, error: updateError } = await client.data
    .from('grievances')
    .update({ status: params.nextStatus, updated_at: now })
    .eq('id', params.grievance.id)
    .select('*')
    .single();

  if (updateError || !updatedRow) {
    return fail(
      updateError?.message ?? 'Unable to update grievance status.',
      updateError?.code,
    );
  }

  const { error: historyError } = await client.data
    .from('grievance_history')
    .insert({
      grievance_id: params.grievance.id,
      changed_by: params.actorId ?? null,
      old_status: params.grievance.status,
      new_status: params.nextStatus,
      note:
        trimmedNote ||
        `Status updated to ${getGrievanceStatusMeta(params.nextStatus).label}`,
    });

  if (historyError) {
    return fail(historyError.message, historyError.code);
  }

  const { data: refreshedHistory } = await client.data
    .from('grievance_history')
    .select('*')
    .eq('grievance_id', params.grievance.id)
    .order('created_at', { ascending: true });

  return ok({
    grievance: updatedRow,
    history: refreshedHistory ?? [],
  });
}
