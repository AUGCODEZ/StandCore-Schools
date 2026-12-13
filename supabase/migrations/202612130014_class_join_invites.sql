-- StandCore Schools: Instant Class Join Codes & Printable QR Passes
-- Migration 0014:
--   1. Creates public.school_invite_codes and public.school_invite_redemptions with strict school_id & role invariants.
--   2. Locks direct RLS access on school_invite_codes strictly to administrator and principal roles of that school (or platform super admin).
--   3. Provides read-only preview_school_invite_code(p_code) for /register?invite= prefill and atomic SECURITY DEFINER redeem_school_invite_code(p_code).
--   4. Hardens guard_profile_sensitive_fields() and handle_new_auth_user() so invite-code student signups bind strictly to the invite's school with role = 'student'.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Tables: school_invite_codes & school_invite_redemptions
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.school_invite_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES public.schools (id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  grade_level TEXT,
  section TEXT,
  assigned_role TEXT NOT NULL DEFAULT 'student',
  max_uses INTEGER NOT NULL DEFAULT 45,
  used_count INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT school_invite_codes_code_format CHECK (
    code ~ '^[A-Z0-9][A-Z0-9-]{6,14}[A-Z0-9]$'
    AND char_length(code) BETWEEN 8 AND 16
  ),
  CONSTRAINT school_invite_codes_label_not_blank CHECK (
    char_length(trim(label)) BETWEEN 2 AND 120
  ),
  CONSTRAINT school_invite_codes_student_only CHECK (assigned_role = 'student'),
  CONSTRAINT school_invite_codes_max_uses_bounds CHECK (max_uses BETWEEN 1 AND 500),
  CONSTRAINT school_invite_codes_used_count_bounds CHECK (
    used_count >= 0 AND used_count <= max_uses
  )
);

CREATE INDEX IF NOT EXISTS school_invite_codes_school_created_idx
  ON public.school_invite_codes (school_id, created_at DESC);

CREATE INDEX IF NOT EXISTS school_invite_codes_upper_code_idx
  ON public.school_invite_codes (upper(code));

CREATE TABLE IF NOT EXISTS public.school_invite_redemptions (
  invite_id UUID NOT NULL REFERENCES public.school_invite_codes (id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  redeemed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (invite_id, user_id)
);

-- ---------------------------------------------------------------------------
-- 2. Immutable Column & Seat Counter Guard Trigger on school_invite_codes
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.guard_school_invite_code_mutations()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.code := upper(trim(NEW.code));
    NEW.label := trim(NEW.label);
    NEW.grade_level := NULLIF(trim(COALESCE(NEW.grade_level, '')), '');
    NEW.section := NULLIF(trim(COALESCE(NEW.section, '')), '');
    NEW.assigned_role := 'student';

    IF NEW.used_count IS DISTINCT FROM 0 THEN
      NEW.used_count := 0;
    END IF;

    RETURN NEW;
  END IF;

  -- On UPDATE: preserve immutable identity/school/role attributes.
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.school_id IS DISTINCT FROM OLD.school_id
     OR NEW.code IS DISTINCT FROM OLD.code
     OR NEW.assigned_role IS DISTINCT FROM OLD.assigned_role
     OR NEW.created_by IS DISTINCT FROM OLD.created_by
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Invite code school, code string, role, and ownership are immutable.';
  END IF;

  -- Direct client updates cannot alter used_count; only atomic RPC / signup trigger may increment it.
  IF NEW.used_count IS DISTINCT FROM OLD.used_count
     AND current_setting('standcore.allow_invite_counter_increment', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'Invite seat count can only be updated via invite redemption.';
  END IF;

  NEW.label := trim(NEW.label);
  NEW.grade_level := NULLIF(trim(COALESCE(NEW.grade_level, '')), '');
  NEW.section := NULLIF(trim(COALESCE(NEW.section, '')), '');

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS school_invite_codes_guard_mutations ON public.school_invite_codes;
CREATE TRIGGER school_invite_codes_guard_mutations
  BEFORE INSERT OR UPDATE ON public.school_invite_codes
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_school_invite_code_mutations();

-- ---------------------------------------------------------------------------
-- 3. Row-Level Security Policies
-- ---------------------------------------------------------------------------

ALTER TABLE public.school_invite_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_invite_redemptions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.school_invite_codes FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.school_invite_redemptions FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE ON TABLE public.school_invite_codes TO authenticated;

DROP POLICY IF EXISTS school_invite_codes_select_admin_scoped ON public.school_invite_codes;
CREATE POLICY school_invite_codes_select_admin_scoped
  ON public.school_invite_codes
  FOR SELECT
  TO authenticated
  USING (
    public.is_school_admin(school_id)
    OR public.is_platform_super_admin()
  );

DROP POLICY IF EXISTS school_invite_codes_insert_admin_scoped ON public.school_invite_codes;
CREATE POLICY school_invite_codes_insert_admin_scoped
  ON public.school_invite_codes
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (public.is_school_admin(school_id) OR public.is_platform_super_admin())
    AND created_by = auth.uid()
    AND assigned_role = 'student'
    AND used_count = 0
  );

DROP POLICY IF EXISTS school_invite_codes_update_admin_scoped ON public.school_invite_codes;
CREATE POLICY school_invite_codes_update_admin_scoped
  ON public.school_invite_codes
  FOR UPDATE
  TO authenticated
  USING (
    public.is_school_admin(school_id)
    OR public.is_platform_super_admin()
  )
  WITH CHECK (
    (public.is_school_admin(school_id) OR public.is_platform_super_admin())
    AND assigned_role = 'student'
  );

-- ---------------------------------------------------------------------------
-- 4. Guard Update + Signup Trigger + Preview / Redeem RPCs
-- ---------------------------------------------------------------------------

-- Allow atomic student-only invite linking inside redeem_school_invite_code() while
-- preserving full tamper protection for all direct updates and privilege fields.
CREATE OR REPLACE FUNCTION public.guard_profile_sensitive_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_id UUID;
  actor_role public.user_role;
  actor_school_id UUID;
  actor_active BOOLEAN;
  actor_platform_super_admin BOOLEAN;
BEGIN
  IF current_setting('standcore.allow_invite_redeem', true) = 'on' THEN
    IF NEW.role IS DISTINCT FROM 'student'::public.user_role
       OR NEW.is_super_admin = true
       OR NEW.can_access_grievances = true THEN
      RAISE EXCEPTION 'Invite redemption cannot assign elevated privileges.';
    END IF;
    RETURN NEW;
  END IF;

  actor_id := auth.uid();

  -- Allow direct migrations / service-role administrative operations where auth.uid() is NULL.
  IF actor_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT
    p.role,
    p.school_id,
    (p.account_status = 'active'::public.account_status),
    p.is_super_admin
  INTO actor_role, actor_school_id, actor_active, actor_platform_super_admin
  FROM public.profiles AS p
  WHERE p.id = actor_id;

  IF NOT COALESCE(actor_active, false) THEN
    IF OLD.id <> actor_id THEN
      RAISE EXCEPTION 'Inactive accounts cannot modify other profiles.';
    END IF;
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.school_id IS DISTINCT FROM OLD.school_id
       OR NEW.school_user_id IS DISTINCT FROM OLD.school_user_id
       OR NEW.can_access_grievances IS DISTINCT FROM OLD.can_access_grievances
       OR NEW.is_super_admin IS DISTINCT FROM OLD.is_super_admin
       OR NEW.account_status IS DISTINCT FROM OLD.account_status
       OR NEW.email IS DISTINCT FROM OLD.email THEN
      RAISE EXCEPTION 'Users cannot modify their role, school assignment, identifiers, permissions, email, or account status.';
    END IF;
    RETURN NEW;
  END IF;

  -- Only an active platform super admin (is_super_admin = true) or role = 'super_admin' may manage across schools.
  IF COALESCE(actor_platform_super_admin, false) OR actor_role = 'super_admin'::public.user_role THEN
    IF NEW.is_super_admin IS DISTINCT FROM OLD.is_super_admin
       AND NOT COALESCE(actor_platform_super_admin, false) THEN
      RAISE EXCEPTION 'Only an existing platform super admin can modify is_super_admin.';
    END IF;
    RETURN NEW;
  END IF;

  -- Non-super-admins can never grant, revoke, or modify super_admin role or is_super_admin flag.
  IF OLD.role = 'super_admin'::public.user_role
     OR NEW.role = 'super_admin'::public.user_role
     OR OLD.is_super_admin = true
     OR NEW.is_super_admin = true
     OR NEW.is_super_admin IS DISTINCT FROM OLD.is_super_admin THEN
    RAISE EXCEPTION 'Platform super-admin privileges can only be managed by an active platform super admin.';
  END IF;

  -- Non-super-admins can never move profiles across schools.
  IF NEW.school_id IS DISTINCT FROM OLD.school_id THEN
    RAISE EXCEPTION 'Users cannot change school_id directly.';
  END IF;

  -- Users updating their own profile cannot change protected fields.
  IF OLD.id = actor_id THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.school_user_id IS DISTINCT FROM OLD.school_user_id
       OR NEW.can_access_grievances IS DISTINCT FROM OLD.can_access_grievances
       OR NEW.is_super_admin IS DISTINCT FROM OLD.is_super_admin
       OR NEW.account_status IS DISTINCT FROM OLD.account_status
       OR NEW.email IS DISTINCT FROM OLD.email THEN
      RAISE EXCEPTION 'Users cannot modify their own role, identifier, email, or account permissions.';
    END IF;
    RETURN NEW;
  END IF;

  -- Updating another user within the same school requires administrator or principal role.
  IF actor_school_id IS DISTINCT FROM OLD.school_id
     OR actor_role NOT IN ('administrator'::public.user_role, 'principal'::public.user_role) THEN
    RAISE EXCEPTION 'Insufficient permissions to modify this profile.';
  END IF;

  -- Only a principal (or super_admin above) may assign or modify the principal role.
  IF (OLD.role = 'principal'::public.user_role OR NEW.role = 'principal'::public.user_role)
     AND actor_role <> 'principal'::public.user_role THEN
    RAISE EXCEPTION 'Only a principal or super_admin can manage principal role assignments.';
  END IF;

  -- Only a principal (or super_admin above) may grant or revoke explicit grievance queue access.
  IF NEW.can_access_grievances IS DISTINCT FROM OLD.can_access_grievances
     AND actor_role <> 'principal'::public.user_role THEN
    RAISE EXCEPTION 'Only a principal or super_admin can modify grievance access permissions.';
  END IF;

  RETURN NEW;
END;
$$;

-- Read-only preview helper for /register?invite=CODE before user account exists.
-- Never enumerates codes and never leaks creator or seat metrics.
CREATE OR REPLACE FUNCTION public.preview_school_invite_code(p_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_normalized TEXT;
  v_row RECORD;
BEGIN
  v_normalized := upper(trim(COALESCE(p_code, '')));
  IF v_normalized = '' THEN
    RAISE EXCEPTION 'Class join code is required.' USING ERRCODE = '22023';
  END IF;

  SELECT
    i.code,
    i.label,
    i.grade_level,
    i.section,
    i.is_active,
    i.expires_at,
    i.used_count,
    i.max_uses,
    s.id AS school_id,
    s.name AS school_name,
    s.school_code,
    s.status AS school_status
  INTO v_row
  FROM public.school_invite_codes AS i
  JOIN public.schools AS s ON s.id = i.school_id
  WHERE upper(i.code) = v_normalized
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid class join code.' USING ERRCODE = 'P0002';
  END IF;

  IF NOT v_row.is_active THEN
    RAISE EXCEPTION 'This class join code has been revoked.' USING ERRCODE = 'P0001';
  END IF;

  IF now() >= v_row.expires_at THEN
    RAISE EXCEPTION 'This class join code has expired.' USING ERRCODE = 'P0001';
  END IF;

  IF v_row.used_count >= v_row.max_uses THEN
    RAISE EXCEPTION 'This class join code has reached its seat limit.' USING ERRCODE = 'P0001';
  END IF;

  IF v_row.school_status = 'suspended'::public.school_status THEN
    RAISE EXCEPTION 'Registration is closed because this school is currently suspended.' USING ERRCODE = 'P0001';
  END IF;

  RETURN jsonb_build_object(
    'code', v_row.code,
    'school_id', v_row.school_id,
    'school_code', v_row.school_code,
    'school_name', v_row.school_name,
    'label', v_row.label,
    'grade_level', v_row.grade_level,
    'section', v_row.section
  );
END;
$$;

REVOKE ALL ON FUNCTION public.preview_school_invite_code(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.preview_school_invite_code(TEXT) TO anon, authenticated;

-- Atomic authenticated RPC to redeem an invite code and bind the caller as a student of that school.
CREATE OR REPLACE FUNCTION public.redeem_school_invite_code(p_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID;
  v_normalized TEXT;
  v_invite RECORD;
  v_already_claimed BOOLEAN;
  v_existing_profile RECORD;
  v_seq_val BIGINT;
  v_generated_school_user_id TEXT;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to redeem a class join code.' USING ERRCODE = '42501';
  END IF;

  v_normalized := upper(trim(COALESCE(p_code, '')));
  IF v_normalized = '' THEN
    RAISE EXCEPTION 'Class join code is required.' USING ERRCODE = '22023';
  END IF;

  SELECT
    i.id,
    i.school_id,
    i.code,
    i.label,
    i.grade_level,
    i.section,
    i.is_active,
    i.expires_at,
    i.used_count,
    i.max_uses,
    s.school_code,
    s.name AS school_name,
    s.status AS school_status
  INTO v_invite
  FROM public.school_invite_codes AS i
  JOIN public.schools AS s ON s.id = i.school_id
  WHERE upper(i.code) = v_normalized
  FOR UPDATE OF i;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid class join code.' USING ERRCODE = 'P0002';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.school_invite_redemptions AS r
    WHERE r.invite_id = v_invite.id
      AND r.user_id = v_user_id
  ) INTO v_already_claimed;

  IF NOT v_already_claimed THEN
    IF NOT v_invite.is_active THEN
      RAISE EXCEPTION 'This class join code has been revoked.' USING ERRCODE = 'P0001';
    END IF;

    IF now() >= v_invite.expires_at THEN
      RAISE EXCEPTION 'This class join code has expired.' USING ERRCODE = 'P0001';
    END IF;

    IF v_invite.used_count >= v_invite.max_uses THEN
      RAISE EXCEPTION 'This class join code has reached its seat limit.' USING ERRCODE = 'P0001';
    END IF;

    IF v_invite.school_status = 'suspended'::public.school_status THEN
      RAISE EXCEPTION 'Registration is closed because this school is currently suspended.' USING ERRCODE = 'P0001';
    END IF;

    SELECT p.school_id, p.school_user_id, p.role
    INTO v_existing_profile
    FROM public.profiles AS p
    WHERE p.id = v_user_id;

    -- Prevent staff/super-admin profiles from silently demoting or switching tenants via join codes.
    IF FOUND AND v_existing_profile.role <> 'student'::public.user_role THEN
      RAISE EXCEPTION 'Class join codes can only be redeemed by student accounts.' USING ERRCODE = '42501';
    END IF;

    IF FOUND AND v_existing_profile.school_id IS NOT NULL
       AND v_existing_profile.school_id IS DISTINCT FROM v_invite.school_id THEN
      RAISE EXCEPTION 'Your student account is already enrolled in another school.' USING ERRCODE = '42501';
    END IF;

    v_generated_school_user_id := v_existing_profile.school_user_id;
    IF v_generated_school_user_id IS NULL THEN
      LOOP
        v_seq_val := nextval('public.student_user_id_seq');
        v_generated_school_user_id := 'STU-' || v_seq_val::text;

        EXIT WHEN NOT EXISTS (
          SELECT 1
          FROM public.profiles AS p
          WHERE p.school_id = v_invite.school_id
            AND lower(p.school_user_id) = lower(v_generated_school_user_id)
        );
      END LOOP;
    END IF;

    INSERT INTO public.school_invite_redemptions (invite_id, user_id)
    VALUES (v_invite.id, v_user_id);

    PERFORM set_config('standcore.allow_invite_counter_increment', 'on', true);
    UPDATE public.school_invite_codes
    SET used_count = used_count + 1
    WHERE id = v_invite.id;
    PERFORM set_config('standcore.allow_invite_counter_increment', 'off', true);

    PERFORM set_config('standcore.allow_invite_redeem', 'on', true);
    UPDATE public.profiles
    SET
      school_id = v_invite.school_id,
      school_user_id = COALESCE(school_user_id, v_generated_school_user_id),
      role = 'student'::public.user_role,
      account_status = 'active'::public.account_status,
      can_access_grievances = false,
      is_super_admin = false
    WHERE id = v_user_id;
    PERFORM set_config('standcore.allow_invite_redeem', 'off', true);
  END IF;

  RETURN jsonb_build_object(
    'school_id', v_invite.school_id,
    'school_code', v_invite.school_code,
    'label', v_invite.label,
    'grade_level', v_invite.grade_level,
    'section', v_invite.section
  );
END;
$$;

REVOKE ALL ON FUNCTION public.redeem_school_invite_code(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.redeem_school_invite_code(TEXT) TO authenticated;

-- Update auth.users signup trigger to support optional invite_code while strictly enforcing
-- student-only role, seat limits, expiry, and school suspension rules atomically at signup time.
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
