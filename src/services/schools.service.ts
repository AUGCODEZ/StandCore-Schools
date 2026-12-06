import type { School, SchoolInsert, SchoolUpdate } from '../types/database';
import { requireSupabaseClient, toServiceResult, type ServiceResult } from './base';

export async function listSchools(): Promise<ServiceResult<School[]>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data
    .from('schools')
    .select('*')
    .order('name', { ascending: true });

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

export async function createSchool(input: SchoolInsert): Promise<ServiceResult<School>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data
    .from('schools')
    .insert({
      ...input,
      name: input.name.trim(),
      school_code: input.school_code.trim(),
    })
    .select('*')
    .single();

  return toServiceResult(data, error);
}

export async function updateSchool(
  schoolId: string,
  updates: SchoolUpdate,
): Promise<ServiceResult<School>> {
  const client = requireSupabaseClient();
  if (client.error) return client;

  const { data, error } = await client.data
    .from('schools')
    .update(updates)
    .eq('id', schoolId)
    .select('*')
    .single();

  return toServiceResult(data, error);
}
