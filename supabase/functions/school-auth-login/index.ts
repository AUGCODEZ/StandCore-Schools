// StandCore Schools — Secure School-Issued Credential Sign-In Edge Function
// Maps (school_code, school_user_id | email, password) -> Supabase Auth session
// without exposing school or account enumeration to unauthenticated callers.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const GENERIC_AUTH_ERROR = 'Invalid school credentials.';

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

  if (!supabaseUrl || !serviceRoleKey || !anonKey) {
    return jsonResponse({ error: 'Authentication service is not configured.' }, 500);
  }

  let payload: {
    schoolCode?: string;
    userIdentifier?: string;
    password?: string;
  };

  try {
    payload = await req.json();
  } catch {
    return jsonResponse({ error: GENERIC_AUTH_ERROR }, 400);
  }

  const schoolCode = (payload.schoolCode ?? '').trim();
  const userIdentifier = (payload.userIdentifier ?? '').trim();
  const password = payload.password ?? '';

  if (!schoolCode || !userIdentifier || !password) {
    return jsonResponse({ error: GENERIC_AUTH_ERROR }, 400);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Resolve school strictly on the server and block suspended campuses.
  const { data: school, error: schoolError } = await adminClient
    .from('schools')
    .select('id, school_code, status')
    .ilike('school_code', schoolCode)
    .maybeSingle();

  if (schoolError || !school) {
    return jsonResponse({ error: GENERIC_AUTH_ERROR }, 401);
  }

  if (school.status === 'suspended') {
    return jsonResponse(
      {
        error:
          'This school campus is currently suspended. Contact your StandCore platform administrator.',
        code: 'SCHOOL_SUSPENDED',
      },
      403,
    );
  }

  // 2. Resolve profile within that exact school by school_user_id or email.
  const normalizedIdentifier = userIdentifier.toLowerCase();
  const isEmailLike = normalizedIdentifier.includes('@');

  const profileQuery = adminClient
    .from('profiles')
    .select('id, email, account_status')
    .eq('school_id', school.id);

  const { data: profile, error: profileError } = isEmailLike
    ? await profileQuery.ilike('email', normalizedIdentifier).maybeSingle()
    : await profileQuery.ilike('school_user_id', normalizedIdentifier).maybeSingle();

  if (profileError || !profile || !profile.email) {
    return jsonResponse({ error: GENERIC_AUTH_ERROR }, 401);
  }

  // 3. Authenticate password against Supabase Auth.
  const authClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: signInData, error: signInError } =
    await authClient.auth.signInWithPassword({
      email: profile.email,
      password,
    });

  if (signInError || !signInData.session) {
    return jsonResponse({ error: GENERIC_AUTH_ERROR }, 401);
  }

  return jsonResponse(
    {
      access_token: signInData.session.access_token,
      refresh_token: signInData.session.refresh_token,
    },
    200,
  );
});
