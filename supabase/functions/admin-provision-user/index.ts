// StandCore Schools — School-Authorised Account Provisioning Edge Function
// Allows active Platform Super Admins (is_super_admin = true) to provision initial principals/admins
// for any valid school, and active school admins/principals to provision strictly inside their school.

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

const ROLE_USER_ID_PREFIX: Record<string, string> = {
  principal: 'PRI',
  administrator: 'ADM',
  counsellor: 'COU',
  teacher: 'TCH',
  student: 'STU',
};

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

async function generateNextSchoolUserId(
  adminClient: ReturnType<typeof createClient>,
  schoolId: string,
  role: string,
): Promise<string> {
  const prefix = ROLE_USER_ID_PREFIX[role] ?? 'USR';
  const { data: existing } = await adminClient
    .from('profiles')
    .select('school_user_id')
    .eq('school_id', schoolId)
    .ilike('school_user_id', `${prefix}-%`);

  let maxNum = 1000;
  for (const row of existing ?? []) {
    const rawId = (row as { school_user_id?: string | null }).school_user_id ?? '';
    const match = new RegExp(`^${prefix}-(\\d+)$`, 'i').exec(rawId);
    if (match) {
      const parsed = Number.parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }

  return `${prefix}-${maxNum + 1}`;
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
    .select('id, school_id, role, account_status, is_super_admin')
    .eq('id', userData.user.id)
    .maybeSingle();

  const isPlatformSuperAdmin = Boolean(actorProfile?.is_super_admin);

  if (
    actorError ||
    !actorProfile ||
    actorProfile.account_status !== 'active' ||
    (!isPlatformSuperAdmin &&
      !['administrator', 'principal'].includes(actorProfile.role))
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
  const requestedSchoolUserId = body.schoolUserId?.trim() || null;
  const requestedRole = (body.role ?? 'student').trim().toLowerCase();

  if (!email || temporaryPassword.length < 10 || !fullName) {
    return jsonResponse(
      { error: 'Valid email, full name, and a password of at least 10 characters are required.' },
      400,
    );
  }

  // Enforce strict role boundaries: never trust arbitrary elevation.
  if (requestedRole === 'super_admin' && !isPlatformSuperAdmin) {
    return jsonResponse({ error: 'Cannot assign super_admin role.' }, 403);
  }
  if (requestedRole !== 'super_admin' && !ALLOWED_SCHOOL_ROLES.has(requestedRole)) {
    return jsonResponse({ error: 'Invalid role selection.' }, 400);
  }
  if (
    requestedRole === 'principal' &&
    !isPlatformSuperAdmin &&
    actorProfile.role === 'administrator'
  ) {
    return jsonResponse(
      { error: 'Only an active principal or Platform Super Admin can provision a principal account.' },
      403,
    );
  }

  // Enforce school isolation: school admins stay inside their school; Platform Super Admins target explicit schoolId.
  const targetSchoolId = isPlatformSuperAdmin
    ? body.schoolId?.trim() || null
    : actorProfile.school_id;

  if (requestedRole !== 'super_admin' && !targetSchoolId) {
    return jsonResponse({ error: 'Target school_id is required.' }, 400);
  }

  if (targetSchoolId) {
    const { data: targetSchool, error: schoolLookupError } = await adminClient
      .from('schools')
      .select('id, status')
      .eq('id', targetSchoolId)
      .maybeSingle();

    if (schoolLookupError || !targetSchool) {
      return jsonResponse({ error: 'Target school not found.' }, 400);
    }

    if (!isPlatformSuperAdmin && targetSchool.status === 'suspended') {
      return jsonResponse(
        { error: 'Cannot provision accounts while this school campus is suspended.' },
        403,
      );
    }
  }

  // Principals default to grievance access enabled; administrators/counsellors follow explicit flag when authorized.
  const canGrantGrievances =
    isPlatformSuperAdmin || actorProfile.role === 'principal';

  const canAccessGrievances =
    requestedRole === 'principal'
      ? body.canAccessGrievances !== undefined
        ? Boolean(body.canAccessGrievances)
        : true
      : Boolean(body.canAccessGrievances) &&
        canGrantGrievances &&
        ['counsellor', 'administrator', 'super_admin'].includes(requestedRole);

  const resolvedSchoolUserId =
    requestedSchoolUserId ||
    (targetSchoolId && requestedRole !== 'super_admin'
      ? await generateNextSchoolUserId(adminClient, targetSchoolId, requestedRole)
      : null);

  // 2. Create Supabase Auth user (trigger creates baseline profile, then we promote atomically).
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

  // 3. Assign verified school_id, school_user_id, role, active status, and force is_super_admin = false.
  const { data: provisionedProfile, error: updateError } = await adminClient
    .from('profiles')
    .update({
      school_id: targetSchoolId,
      school_user_id: resolvedSchoolUserId,
      full_name: fullName,
      email,
      role: requestedRole,
      account_status: 'active',
      can_access_grievances: canAccessGrievances,
      is_super_admin: false,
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
