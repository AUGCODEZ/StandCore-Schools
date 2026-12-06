import type {
  EnrollmentStatus,
  StudentEnrollment,
  StudentEnrollmentInsert,
  StudentEnrollmentUpdate,
} from '../types/database';
import { requireSupabaseClient, toServiceResult, type ServiceResult } from './base';

export interface EnrollmentFilters {
  academicYearId?: string;
  className?: string;
  section?: string;
  enrollmentStatus?: EnrollmentStatus;
}

export async function listEnrollmentsBySchool(
  schoolId: string,
  filters: EnrollmentFilters = {},
): Promise<ServiceResult<StudentEnrollment[]>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  let query = client.data
    .from('student_enrollments')
    .select('*')
    .eq('school_id', schoolId)
    .order('class_name', { ascending: true })
    .order('section', { ascending: true })
    .order('roll_number', { ascending: true });

  if (filters.academicYearId) {
    query = query.eq('academic_year_id', filters.academicYearId);
  }
  if (filters.className) {
    query = query.eq('class_name', filters.className);
  }
  if (filters.section !== undefined) {
    query = query.eq('section', filters.section);
  }
  if (filters.enrollmentStatus) {
    query = query.eq('enrollment_status', filters.enrollmentStatus);
  }

  const { data, error } = await query;
  return toServiceResult(data, error);
}

export async function listStudentEnrollments(
  studentId: string,
  schoolId: string,
): Promise<ServiceResult<StudentEnrollment[]>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data
    .from('student_enrollments')
    .select('*')
    .eq('student_id', studentId)
    .eq('school_id', schoolId)
    .order('created_at', { ascending: false });

  return toServiceResult(data, error);
}

export async function createStudentEnrollment(
  input: StudentEnrollmentInsert,
): Promise<ServiceResult<StudentEnrollment>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data
    .from('student_enrollments')
    .insert({
      ...input,
      class_name: input.class_name.trim(),
      section: (input.section ?? '').trim(),
      roll_number: input.roll_number.trim(),
    })
    .select('*')
    .single();

  return toServiceResult(data, error);
}

export async function updateStudentEnrollment(
  enrollmentId: string,
  schoolId: string,
  updates: Omit<StudentEnrollmentUpdate, 'id' | 'school_id' | 'student_id'>,
): Promise<ServiceResult<StudentEnrollment>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data
    .from('student_enrollments')
    .update(updates)
    .eq('id', enrollmentId)
    .eq('school_id', schoolId)
    .select('*')
    .single();

  return toServiceResult(data, error);
}
