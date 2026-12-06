import type {
  AcademicYear,
  AcademicYearInsert,
  AcademicYearUpdate,
} from '../types/database';
import { requireSupabaseClient, toServiceResult, type ServiceResult } from './base';

export async function listAcademicYearsBySchool(
  schoolId: string,
): Promise<ServiceResult<AcademicYear[]>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data
    .from('academic_years')
    .select('*')
    .eq('school_id', schoolId)
    .order('start_date', { ascending: false });

  return toServiceResult(data, error);
}

export async function getActiveAcademicYear(
  schoolId: string,
): Promise<ServiceResult<AcademicYear>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data
    .from('academic_years')
    .select('*')
    .eq('school_id', schoolId)
    .eq('is_active', true)
    .maybeSingle();

  return toServiceResult(data, error, 'No active academic year configured.');
}

export async function createAcademicYear(
  input: AcademicYearInsert,
): Promise<ServiceResult<AcademicYear>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data
    .from('academic_years')
    .insert({
      ...input,
      year_name: input.year_name.trim(),
    })
    .select('*')
    .single();

  return toServiceResult(data, error);
}

export async function updateAcademicYear(
  yearId: string,
  schoolId: string,
  updates: Omit<AcademicYearUpdate, 'id' | 'school_id'>,
): Promise<ServiceResult<AcademicYear>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data
    .from('academic_years')
    .update(updates)
    .eq('id', yearId)
    .eq('school_id', schoolId)
    .select('*')
    .single();

  return toServiceResult(data, error);
}

export async function setActiveAcademicYear(
  schoolId: string,
  yearId: string,
): Promise<ServiceResult<AcademicYear>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data.rpc('set_active_academic_year', {
    target_school_id: schoolId,
    target_year_id: yearId,
  });

  return toServiceResult(data, error);
}
