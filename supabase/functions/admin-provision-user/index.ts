// StandCore Schools — School-Authorised Account Provisioning Edge Function
// Allows authenticated active administrators, principals, and super_admins to
// provision school accounts safely without exposing service_role keys to the client.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const ALLOWED_SCHOOL_ROLES = new Set([
  'student',
  'teacher',
  'counsellor',
  'administrator',
  'principal',
]);

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const authHeader = req.headers.get('Authorization');

  if (!supabaseUrl || !serviceRoleKey || !anonKey) {
    return jsonResponse({ error: 'Provisioning service is not configured.' }, 500);
  }

  if (!authHeader) {
    return jsonResponse({ error: 'Unauthorized.' }, 401);
  }

  // 1. Verify caller identity from their JWT.
  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userError } = await callerClient.auth.getUser();
  if (userError || !userData.user) {
    return jsonResponse({ error: 'Unauthorized.' }, 401);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: actorProfile, error: actorError } = await adminClient
    .from('profiles')
    .select('id, school_id, role, account_status')
    .eq('id', userData.user.id)
    .maybeSingle();

  if (
    actorError ||
    !actorProfile ||
    actorProfile.account_status !== 'active' ||
    !['administrator', 'principal', 'super_admin'].includes(actorProfile.role)
  ) {
    return jsonResponse({ error: 'Insufficient permissions.' }, 403);
  }

  let body: {
    email?: string;
    temporaryPassword?: string;
    fullName?: string;
    schoolUserId?: string;
    role?: string;
    schoolId?: string;
    canAccessGrievances?: boolean;
  };

  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: 'Invalid request payload.' }, 400);
  }

  const email = (body.email ?? '').trim().toLowerCase();
  const temporaryPassword = body.temporaryPassword ?? '';
  const fullName = (body.fullName ?? '').trim();
  const schoolUserId = body.schoolUserId?.trim() || null;
  const requestedRole = (body.role ?? 'student').trim();

  if (!email || temporaryPassword.length < 10 || !fullName) {
    return jsonResponse(
      { error: 'Valid email, full name, and a password of at least 10 characters are required.' },
      400,
    );
  }

  // Enforce strict role boundaries: never trust arbitrary elevation.
  const isSuperAdmin = actorProfile.role === 'super_admin';
  if (requestedRole === 'super_admin' && !isSuperAdmin) {
    return jsonResponse({ error: 'Cannot assign super_admin role.' }, 403);
  }
  if (!isSuperAdmin && !ALLOWED_SCHOOL_ROLES.has(requestedRole)) {
    return jsonResponse({ error: 'Invalid role selection.' }, 400);
  }
  if (requestedRole === 'principal' && actorProfile.role === 'administrator') {
    return jsonResponse(
      { error: 'Only a principal or super_admin can provision a principal account.' },
      403,
    );
  }

  // Enforce school isolation: school admins can ONLY provision inside their own school.
  const targetSchoolId = isSuperAdmin
    ? body.schoolId?.trim() || null
    : actorProfile.school_id;

  if (requestedRole !== 'super_admin' && !targetSchoolId) {
    return jsonResponse({ error: 'Target school_id is required.' }, 400);
  }

  const canAccessGrievances =
    Boolean(body.canAccessGrievances) &&
    ['counsellor', 'administrator', 'principal', 'super_admin'].includes(requestedRole) &&
    (actorProfile.role === 'principal' || isSuperAdmin);

  // 2. Create Supabase Auth user (trigger creates pending profile, then we promote atomically).
  const { data: createdAuth, error: createError } =
    await adminClient.auth.admin.createUser({
      email,
      password: temporaryPassword,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });

  if (createError || !createdAuth.user) {
    return jsonResponse(
      { error: createError?.message ?? 'Unable to create account.' },
      400,
    );
  }

  // 3. Assign verified school_id, school_user_id, role, and active status.
  const { data: provisionedProfile, error: updateError } = await adminClient
    .from('profiles')
    .update({
      school_id: targetSchoolId,
      school_user_id: schoolUserId,
      full_name: fullName,
      email,
      role: requestedRole,
      account_status: 'active',
      can_access_grievances: canAccessGrievances,
    })
    .eq('id', createdAuth.user.id)
    .select('*')
    .single();

  if (updateError) {
    // Roll back Auth user if profile assignment fails to keep state consistent.
    await adminClient.auth.admin.deleteUser(createdAuth.user.id);
    return jsonResponse({ error: updateError.message }, 400);
  }

  return jsonResponse({ profile: provisionedProfile }, 201);
});
