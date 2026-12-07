-- StandCore Schools: Self-Serve Registration & Auto-Active School Provisioning
-- Migration 0007: Updates handle_new_auth_user() so self-serve signups into a valid school_code
-- (or the active demo campus fallback when omitted) immediately receive account_status = 'active',
-- school_id, and a unique STU-XXXX / TCH-XXXX school_user_id while strictly blocking privilege escalation.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Concurrency-Safe Sequences for Self-Serve School User IDs
-- ---------------------------------------------------------------------------

CREATE SEQUENCE IF NOT EXISTS public.student_user_id_seq START WITH 1001;
CREATE SEQUENCE IF NOT EXISTS public.teacher_user_id_seq START WITH 1001;

REVOKE ALL ON SEQUENCE public.student_user_id_seq FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.teacher_user_id_seq FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Harden & Enable Self-Serve Auth Provisioning Trigger
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  requested_full_name TEXT;
  requested_role_raw TEXT;
  requested_school_code TEXT;
  assigned_role public.user_role;
  target_school_id UUID;
  assigned_status public.account_status;
  generated_school_user_id TEXT;
  id_prefix TEXT;
  seq_val BIGINT;
BEGIN
  requested_full_name := COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''), '');
  requested_role_raw := lower(COALESCE(trim(NEW.raw_user_meta_data ->> 'role'), 'student'));
  requested_school_code := COALESCE(trim(NEW.raw_user_meta_data ->> 'school_code'), '');

  -- Strict role allowlist: self-serve signups may ONLY ever hold student or teacher.
  -- administrator, principal, counsellor, and super_admin are never assignable via signup metadata.
  IF requested_role_raw = 'teacher' THEN
    assigned_role := 'teacher'::public.user_role;
    id_prefix := 'TCH-';
  ELSE
    assigned_role := 'student'::public.user_role;
    id_prefix := 'STU-';
  END IF;

  -- Resolve school_id exclusively from school_code (never trusting arbitrary client school_id UUIDs).
  IF requested_school_code <> '' THEN
    SELECT s.id
    INTO target_school_id
    FROM public.schools AS s
    WHERE lower(s.school_code) = lower(requested_school_code)
    LIMIT 1;

    IF target_school_id IS NULL THEN
      RAISE EXCEPTION 'Invalid school code "%". Check your school code or leave it blank for the demo campus.', requested_school_code;
    END IF;
  ELSE
    -- Fallback to active demo school ('SCH-TEST'), or the earliest configured campus if renamed.
    SELECT s.id
    INTO target_school_id
    FROM public.schools AS s
    WHERE lower(s.school_code) = 'sch-test'
    LIMIT 1;

    IF target_school_id IS NULL THEN
      SELECT s.id
      INTO target_school_id
      FROM public.schools AS s
      ORDER BY s.created_at ASC
      LIMIT 1;
    END IF;
  END IF;

  IF target_school_id IS NOT NULL THEN
    assigned_status := 'active'::public.account_status;

    LOOP
      IF assigned_role = 'teacher'::public.user_role THEN
        seq_val := nextval('public.teacher_user_id_seq');
      ELSE
        seq_val := nextval('public.student_user_id_seq');
      END IF;

      generated_school_user_id := id_prefix || seq_val::text;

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
    assigned_role,
    assigned_status,
    false,
    false
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

COMMIT;
