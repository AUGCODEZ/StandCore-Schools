-- StandCore Schools: Phase 2 Multi-Tenant School Directory & Suspension Enforcement
-- Migration 0008:
--   1. Adds school_status enum ('pilot', 'active', 'suspended'), status, pilot_ends_at, updated_at to public.schools.
--   2. Protects sensitive school columns via guard_school_sensitive_fields() and updates public.schools RLS to is_platform_super_admin().
--   3. Rejects self-serve registrations into suspended schools inside handle_new_auth_user().
--   4. Enforces school suspension in DB membership helpers without modifying grievances or grievance_history RLS policies.
--   5. Adds aggregate-only get_platform_schools_overview() RPC with zero access to grievances or student PII.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Extend public.schools with Lifecycle Status & Pilot Tracking
-- ---------------------------------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_type AS t
    JOIN pg_namespace AS n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public'
      AND t.typname = 'school_status'
  ) THEN
    CREATE TYPE public.school_status AS ENUM ('pilot', 'active', 'suspended');
  END IF;
END $$;

ALTER TABLE public.schools
  ADD COLUMN IF NOT EXISTS status public.school_status NOT NULL DEFAULT 'pilot',
  ADD COLUMN IF NOT EXISTS pilot_ends_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- Backfill existing pre-Phase-2 campuses (including SCH-TEST) to 'active' so live logins stay seamless.
UPDATE public.schools
SET status = 'active'::public.school_status
WHERE status = 'pilot'::public.school_status;

CREATE INDEX IF NOT EXISTS schools_status_idx
  ON public.schools (status);

DROP TRIGGER IF EXISTS schools_set_updated_at ON public.schools;
CREATE TRIGGER schools_set_updated_at
  BEFORE UPDATE ON public.schools
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. Prevent School Admins From Self-Modifying Status, Pilot Window, or Code
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.guard_school_sensitive_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_id UUID;
BEGIN
  actor_id := auth.uid();

  -- Allow direct SQL migrations and service_role operations.
  IF actor_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- Platform Super Admins (is_super_admin = true) may update all school metadata and status.
  IF public.is_platform_super_admin() THEN
    RETURN NEW;
  END IF;

  IF OLD.status = 'suspended'::public.school_status THEN
    RAISE EXCEPTION 'Suspended school tenants cannot be modified by school administrators.';
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.school_code IS DISTINCT FROM OLD.school_code
     OR NEW.status IS DISTINCT FROM OLD.status
     OR NEW.pilot_ends_at IS DISTINCT FROM OLD.pilot_ends_at THEN
    RAISE EXCEPTION 'Only StandCore Platform Super Admins can modify school status, pilot dates, or school_code.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS schools_guard_sensitive_fields ON public.schools;
CREATE TRIGGER schools_guard_sensitive_fields
  BEFORE UPDATE ON public.schools
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_school_sensitive_fields();

-- ---------------------------------------------------------------------------
-- 3. Update public.schools RLS Policies to is_platform_super_admin()
--    (Allows active-account school members to read own school row status for clean suspension gating.)
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS schools_select_own_or_super_admin ON public.schools;
CREATE POLICY schools_select_own_or_super_admin
  ON public.schools
  FOR SELECT
  TO authenticated
  USING (
    public.is_platform_super_admin()
    OR (
      public.current_user_account_status() = 'active'::public.account_status
      AND id = public.current_user_school_id()
    )
  );

DROP POLICY IF EXISTS schools_insert_super_admin_only ON public.schools;
CREATE POLICY schools_insert_super_admin_only
  ON public.schools
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_platform_super_admin());

DROP POLICY IF EXISTS schools_update_admin_or_super_admin ON public.schools;
CREATE POLICY schools_update_admin_or_super_admin
  ON public.schools
  FOR UPDATE
  TO authenticated
  USING (
    public.is_platform_super_admin()
    OR public.is_school_admin(id)
  )
  WITH CHECK (
    public.is_platform_super_admin()
    OR public.is_school_admin(id)
  );

DROP POLICY IF EXISTS schools_delete_super_admin_only ON public.schools;
CREATE POLICY schools_delete_super_admin_only
  ON public.schools
  FOR DELETE
  TO authenticated
  USING (public.is_platform_super_admin());

-- ---------------------------------------------------------------------------
-- 4. Enforce School Suspension in Core Auth Membership Helpers
--    (Keeps grievances & grievance_history RLS policies completely untouched.)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.current_user_is_active()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles AS p
    LEFT JOIN public.schools AS s
      ON s.id = p.school_id
    WHERE p.id = auth.uid()
      AND p.account_status = 'active'::public.account_status
      AND (
        p.is_super_admin = true
        OR p.role = 'super_admin'::public.user_role
        OR (
          p.school_id IS NOT NULL
          AND s.id IS NOT NULL
          AND s.status <> 'suspended'::public.school_status
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.is_school_admin(target_school_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles AS p
    INNER JOIN public.schools AS s
      ON s.id = p.school_id
    WHERE p.id = auth.uid()
      AND p.school_id = target_school_id
      AND p.account_status = 'active'::public.account_status
      AND s.status <> 'suspended'::public.school_status
      AND p.role IN (
        'administrator'::public.user_role,
        'principal'::public.user_role
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.is_school_staff(target_school_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles AS p
    INNER JOIN public.schools AS s
      ON s.id = p.school_id
    WHERE p.id = auth.uid()
      AND p.school_id = target_school_id
      AND p.account_status = 'active'::public.account_status
      AND s.status <> 'suspended'::public.school_status
      AND p.role IN (
        'teacher'::public.user_role,
        'counsellor'::public.user_role,
        'administrator'::public.user_role,
        'principal'::public.user_role
      )
  );
$$;

-- ---------------------------------------------------------------------------
-- 5. Block Self-Serve Signups Into Suspended Schools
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
  target_school_status public.school_status;
  target_school_code TEXT;
  assigned_status public.account_status;
  generated_school_user_id TEXT;
  id_prefix TEXT;
  seq_val BIGINT;
BEGIN
  requested_full_name := COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''), '');
  requested_role_raw := lower(COALESCE(trim(NEW.raw_user_meta_data ->> 'role'), 'student'));
  requested_school_code := COALESCE(trim(NEW.raw_user_meta_data ->> 'school_code'), '');

  IF requested_role_raw = 'teacher' THEN
    assigned_role := 'teacher'::public.user_role;
    id_prefix := 'TCH-';
  ELSE
    assigned_role := 'student'::public.user_role;
    id_prefix := 'STU-';
  END IF;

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

-- ---------------------------------------------------------------------------
-- 6. Safe Aggregate-Only Telemetry RPC for Platform Super Admins
--    Zero references to public.grievances or public.grievance_history.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_platform_schools_overview()
RETURNS TABLE (
  id UUID,
  name TEXT,
  school_code TEXT,
  logo_url TEXT,
  preferred_language TEXT,
  status public.school_status,
  pilot_ends_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  student_count BIGINT,
  teacher_count BIGINT,
  staff_count BIGINT,
  active_academic_year TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_platform_super_admin() THEN
    RAISE EXCEPTION 'Only StandCore Platform Super Admins (is_super_admin = true) may view school directory telemetry.';
  END IF;

  RETURN QUERY
  SELECT
    s.id,
    s.name,
    s.school_code,
    s.logo_url,
    s.preferred_language,
    s.status,
    s.pilot_ends_at,
    s.created_at,
    s.updated_at,
    COALESCE(pc.student_count, 0)::BIGINT AS student_count,
    COALESCE(pc.teacher_count, 0)::BIGINT AS teacher_count,
    COALESCE(pc.staff_count, 0)::BIGINT AS staff_count,
    ay.year_name AS active_academic_year
  FROM public.schools AS s
  LEFT JOIN LATERAL (
    SELECT
      COUNT(*) FILTER (WHERE p.role = 'student'::public.user_role) AS student_count,
      COUNT(*) FILTER (WHERE p.role = 'teacher'::public.user_role) AS teacher_count,
      COUNT(*) FILTER (
        WHERE p.role IN (
          'administrator'::public.user_role,
          'principal'::public.user_role,
          'counsellor'::public.user_role
        )
      ) AS staff_count
    FROM public.profiles AS p
    WHERE p.school_id = s.id
      AND p.account_status = 'active'::public.account_status
  ) AS pc ON true
  LEFT JOIN LATERAL (
    SELECT a.year_name
    FROM public.academic_years AS a
    WHERE a.school_id = s.id
      AND a.is_active = true
    ORDER BY a.start_date DESC
    LIMIT 1
  ) AS ay ON true
  ORDER BY s.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_platform_schools_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_platform_schools_overview() TO authenticated;

COMMIT;
