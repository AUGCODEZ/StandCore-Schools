-- StandCore Schools: Restrict Self-Serve Sign-Ups Strictly to Student Role
-- Migration 0009: Updates public.handle_new_auth_user() so any public auth.users registration
-- always receives role = 'student' and an STU-XXXX school_user_id, ignoring any teacher or
-- staff role passed in raw_user_meta_data.
-- Service-role provisioning via admin-provision-user continues to assign teacher, counsellor,
-- administrator, and principal roles cleanly after auth user creation.

BEGIN;

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  requested_full_name TEXT;
  requested_school_code TEXT;
  target_school_id UUID;
  target_school_status public.school_status;
  target_school_code TEXT;
  assigned_status public.account_status;
  generated_school_user_id TEXT;
  seq_val BIGINT;
BEGIN
  requested_full_name := COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''), '');
  requested_school_code := COALESCE(trim(NEW.raw_user_meta_data ->> 'school_code'), '');

  IF requested_school_code <> '' THEN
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

  RETURN NEW;
END;
$$;

COMMIT;
