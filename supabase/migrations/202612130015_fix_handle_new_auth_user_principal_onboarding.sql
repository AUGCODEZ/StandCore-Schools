-- StandCore Schools: Hotfix handle_new_auth_user() for Principal Workspace Onboarding
-- Migration 0015:
--   1. Ensures public.student_user_id_seq and public.teacher_user_id_seq exist idempotently.
--   2. Updates public.handle_new_auth_user() so auth users created with workspace_onboarding = 'true'
--      (used by the service-role register-school-workspace Edge Function) receive a safe pending
--      student baseline row without touching school lookups or sequences, allowing immediate
--      service-role upsert to the active principal profile.
--   3. Even if an unprivileged signup caller attempts to forge workspace_onboarding = 'true',
--      they only receive a pending school-less student profile with zero permissions.

BEGIN;

CREATE SEQUENCE IF NOT EXISTS public.student_user_id_seq START WITH 1001;
CREATE SEQUENCE IF NOT EXISTS public.teacher_user_id_seq START WITH 1001;

REVOKE ALL ON SEQUENCE public.student_user_id_seq FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.teacher_user_id_seq FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  requested_full_name TEXT;
  requested_school_code TEXT;
  requested_invite_code TEXT;
  is_workspace_onboarding BOOLEAN;
  v_invite RECORD;
  target_school_id UUID;
  target_school_status public.school_status;
  target_school_code TEXT;
  assigned_status public.account_status;
  generated_school_user_id TEXT;
  seq_val BIGINT;
BEGIN
  requested_full_name := COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''), '');
  requested_school_code := COALESCE(trim(NEW.raw_user_meta_data ->> 'school_code'), '');
  requested_invite_code := upper(COALESCE(trim(NEW.raw_user_meta_data ->> 'invite_code'), ''));
  is_workspace_onboarding :=
    lower(COALESCE(trim(NEW.raw_user_meta_data ->> 'workspace_onboarding'), '')) = 'true';

  -- Workspace onboarding flow (register-school-workspace): insert a safe unprivileged pending
  -- baseline row with NULL school_id so the Edge Function can atomically promote the user
  -- to active principal of the newly created school without trigger lookups failing.
  IF is_workspace_onboarding THEN
    INSERT INTO public.profiles (
      id,
      school_id,
      school_user_id,
      full_name,
      email,
      role,
      account_status,
      can_access_grievances,
      is_super_admin
    )
    VALUES (
      NEW.id,
      NULL,
      NULL,
      requested_full_name,
      COALESCE(NEW.email, ''),
      'student'::public.user_role,
      'pending'::public.account_status,
      false,
      false
    )
    ON CONFLICT (id) DO NOTHING;

    RETURN NEW;
  END IF;

  -- Standard student registration (class join code, explicit school code, or demo campus fallback)
  IF requested_invite_code <> '' THEN
    SELECT
      i.id,
      i.school_id,
      i.is_active,
      i.expires_at,
      i.used_count,
      i.max_uses,
      s.status AS school_status,
      s.school_code
    INTO v_invite
    FROM public.school_invite_codes AS i
    JOIN public.schools AS s ON s.id = i.school_id
    WHERE upper(i.code) = requested_invite_code
    FOR UPDATE OF i;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Invalid class join code "%".', requested_invite_code;
    END IF;

    IF NOT v_invite.is_active THEN
      RAISE EXCEPTION 'Class join code "%" has been revoked.', requested_invite_code;
    END IF;

    IF now() >= v_invite.expires_at THEN
      RAISE EXCEPTION 'Class join code "%" has expired.', requested_invite_code;
    END IF;

    IF v_invite.used_count >= v_invite.max_uses THEN
      RAISE EXCEPTION 'Class join code "%" has reached its seat limit.', requested_invite_code;
    END IF;

    target_school_id := v_invite.school_id;
    target_school_status := v_invite.school_status;
    target_school_code := v_invite.school_code;
  ELSIF requested_school_code <> '' THEN
    SELECT s.id, s.status, s.school_code
    INTO target_school_id, target_school_status, target_school_code
    FROM public.schools AS s
    WHERE lower(s.school_code) = lower(requested_school_code)
    LIMIT 1;

    IF target_school_id IS NULL THEN
      RAISE EXCEPTION 'Invalid school code "%". Check your school code or leave it blank for the demo campus.', requested_school_code;
    END IF;
  ELSE
    SELECT s.id, s.status, s.school_code
    INTO target_school_id, target_school_status, target_school_code
    FROM public.schools AS s
    WHERE lower(s.school_code) = 'sch-test'
    LIMIT 1;

    IF target_school_id IS NULL THEN
      SELECT s.id, s.status, s.school_code
      INTO target_school_id, target_school_status, target_school_code
      FROM public.schools AS s
      ORDER BY s.created_at ASC
      LIMIT 1;
    END IF;
  END IF;

  IF target_school_id IS NOT NULL
     AND target_school_status = 'suspended'::public.school_status THEN
    RAISE EXCEPTION 'Registration is closed because school "%" is currently suspended.', target_school_code;
  END IF;

  IF target_school_id IS NOT NULL THEN
    assigned_status := 'active'::public.account_status;

    LOOP
      seq_val := nextval('public.student_user_id_seq');
      generated_school_user_id := 'STU-' || seq_val::text;

      EXIT WHEN NOT EXISTS (
        SELECT 1
        FROM public.profiles AS p
        WHERE p.school_id = target_school_id
          AND lower(p.school_user_id) = lower(generated_school_user_id)
      );
    END LOOP;
  ELSE
    assigned_status := 'pending'::public.account_status;
    generated_school_user_id := NULL;
  END IF;

  -- Strictly lock self-serve profiles to student with zero elevated permissions.
  INSERT INTO public.profiles (
    id,
    school_id,
    school_user_id,
    full_name,
    email,
    role,
    account_status,
    can_access_grievances,
    is_super_admin
  )
  VALUES (
    NEW.id,
    target_school_id,
    generated_school_user_id,
    requested_full_name,
    COALESCE(NEW.email, ''),
    'student'::public.user_role,
    assigned_status,
    false,
    false
  )
  ON CONFLICT (id) DO NOTHING;

  -- Record atomic seat claim when signup originated from a valid class join code.
  IF requested_invite_code <> '' AND v_invite.id IS NOT NULL THEN
    INSERT INTO public.school_invite_redemptions (invite_id, user_id)
    VALUES (v_invite.id, NEW.id)
    ON CONFLICT (invite_id, user_id) DO NOTHING;

    PERFORM set_config('standcore.allow_invite_counter_increment', 'on', true);
    UPDATE public.school_invite_codes
    SET used_count = used_count + 1
    WHERE id = v_invite.id;
    PERFORM set_config('standcore.allow_invite_counter_increment', 'off', true);
  END IF;

  RETURN NEW;
END;
$$;

COMMIT;
