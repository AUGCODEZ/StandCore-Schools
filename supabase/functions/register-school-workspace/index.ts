// StandCore Schools — Principal Workspace Onboarding Edge Function
// Atomically creates a new active school tenant and provisions its initial active principal
// account without weakening student-only self-signup triggers or exposing cross-tenant access.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const SCHOOL_CODE_REGEX = /^[A-Z0-9-]{4,16}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function validatePasswordStrength(password: string): string | null {
  if (password.length < 10) {
    return 'Password must be at least 10 characters long.';
  }
  if (!/[A-Z]/.test(password)) {
    return 'Password must include at least one uppercase letter.';
  }
  if (!/[a-z]/.test(password)) {
    return 'Password must include at least one lowercase letter.';
  }
  if (!/\d/.test(password)) {
    return 'Password must include at least one number.';
  }
  return null;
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

  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse(
      { error: 'Workspace onboarding service is not configured.' },
      500,
    );
  }

  const rawText = await req.text();
  if (rawText.length > 4096) {
    return jsonResponse({ error: 'Request payload is too large.' }, 413);
  }

  let body: {
    schoolName?: string;
    schoolCode?: string;
    fullName?: string;
    email?: string;
    password?: string;
  };

  try {
    body = JSON.parse(rawText);
  } catch {
    return jsonResponse({ error: 'Invalid JSON request payload.' }, 400);
  }

  const schoolName = (body.schoolName ?? '').trim();
  const schoolCode = (body.schoolCode ?? '').trim().toUpperCase();
  const fullName = (body.fullName ?? '').trim();
  const email = (body.email ?? '').trim().toLowerCase();
  const password = body.password ?? '';

  if (schoolName.length < 2 || schoolName.length > 120) {
    return jsonResponse(
      { error: 'School name must be between 2 and 120 characters.' },
      400,
    );
  }

  if (!SCHOOL_CODE_REGEX.test(schoolCode)) {
    return jsonResponse(
      {
        error:
          'School code must be 4–16 uppercase characters using letters, numbers, or hyphens (e.g., SCH-SPS).',
      },
      400,
    );
  }

  if (fullName.length < 2 || fullName.length > 120) {
    return jsonResponse(
      { error: 'Principal full name must be between 2 and 120 characters.' },
      400,
    );
  }

  if (!EMAIL_REGEX.test(email)) {
    return jsonResponse({ error: 'Enter a valid work email address.' }, 400);
  }

  const passwordError = validatePasswordStrength(password);
  if (passwordError) {
    return jsonResponse({ error: passwordError }, 400);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Check School Code availability before creating tenant row.
  const { data: existingSchool } = await adminClient
    .from('schools')
    .select('id')
    .ilike('school_code', schoolCode)
    .maybeSingle();

  if (existingSchool) {
    return jsonResponse(
      {
        error: `School code "${schoolCode}" is already taken. Choose another unique school code.`,
      },
      409,
    );
  }

  // 1. Insert the new active school tenant (DB trigger also provisions default community channels).
  const { data: newSchool, error: schoolInsertError } = await adminClient
    .from('schools')
    .insert({
      name: schoolName,
      school_code: schoolCode,
      preferred_language: 'en',
      status: 'active',
    })
    .select('id, name, school_code, status')
    .single();

  if (schoolInsertError || !newSchool) {
    console.error('[register-school-workspace] school insert failed', {
      code: schoolInsertError?.code ?? null,
      message: schoolInsertError?.message ?? 'unknown',
      details: schoolInsertError?.details ?? null,
    });
    const isConflict = schoolInsertError?.code === '23505';
    return jsonResponse(
      {
        error: isConflict
          ? `School code "${schoolCode}" is already registered.`
          : schoolInsertError?.message ?? 'Unable to create school workspace.',
      },
      isConflict ? 409 : 400,
    );
  }

  // 2. Create confirmed Supabase Auth user for the principal.
  const { data: createdAuth, error: createUserError } =
    await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        school_code: schoolCode,
        workspace_onboarding: true,
      },
    });

  if (createUserError || !createdAuth.user) {
    console.error('[register-school-workspace] auth createUser failed', {
      status: createUserError?.status ?? null,
      code: createUserError?.code ?? null,
      message: createUserError?.message ?? 'unknown',
    });

    // Roll back the created school row cleanly if user creation fails.
    await adminClient.from('schools').delete().eq('id', newSchool.id);

    const msg = createUserError?.message ?? 'Unable to create principal account.';
    const lower = msg.toLowerCase();
    const isDuplicateEmail =
      lower.includes('already been registered') ||
      lower.includes('already exists') ||
      lower.includes('already registered');

    return jsonResponse(
      {
        error: isDuplicateEmail
          ? 'An account with this work email already exists. Use another email or sign in.'
          : msg,
        detail: createUserError?.code ?? null,
      },
      isDuplicateEmail ? 409 : 400,
    );
  }

  // 3. Upsert verified principal profile bound to the newly created school (is_super_admin stays false).
  const { data: principalProfile, error: profileUpsertError } = await adminClient
    .from('profiles')
    .upsert(
      {
        id: createdAuth.user.id,
        school_id: newSchool.id,
        school_user_id: 'PRI-1001',
        full_name: fullName,
        email,
        role: 'principal',
        account_status: 'active',
        can_access_grievances: true,
        is_super_admin: false,
      },
      { onConflict: 'id' },
    )
    .select(
      'id, school_id, school_user_id, full_name, email, role, account_status, can_access_grievances, is_super_admin',
    )
    .single();

  if (profileUpsertError || !principalProfile) {
    console.error('[register-school-workspace] profile upsert failed', {
      code: profileUpsertError?.code ?? null,
      message: profileUpsertError?.message ?? 'unknown',
      details: profileUpsertError?.details ?? null,
    });

    // Roll back both Auth user and newly created school row cleanly.
    await adminClient.auth.admin.deleteUser(createdAuth.user.id);
    await adminClient.from('schools').delete().eq('id', newSchool.id);

    return jsonResponse(
      {
        error:
          profileUpsertError?.message ??
          'Unable to configure principal profile for the new school.',
        detail: profileUpsertError?.code ?? null,
      },
      400,
    );
  }

  return jsonResponse(
    {
      school: newSchool,
      profile: principalProfile,
    },
    201,
  );
});
