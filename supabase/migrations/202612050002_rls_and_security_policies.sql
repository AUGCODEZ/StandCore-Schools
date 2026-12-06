-- StandCore Schools: Row Level Security & Privilege Escalation Controls
-- Migration 0002: Security helper functions, profile update guards, RLS policies, and atomic academic-year switcher.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Lock Down Anonymous Access
-- ---------------------------------------------------------------------------

REVOKE ALL ON public.schools FROM anon;
REVOKE ALL ON public.profiles FROM anon;
REVOKE ALL ON public.academic_years FROM anon;
REVOKE ALL ON public.student_enrollments FROM anon;

-- ---------------------------------------------------------------------------
-- 2. Security Helper Functions (SECURITY DEFINER to prevent RLS recursion)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.current_user_school_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.school_id
  FROM public.profiles AS p
  WHERE p.id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS public.user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.role
  FROM public.profiles AS p
  WHERE p.id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.current_user_account_status()
RETURNS public.account_status
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.account_status
  FROM public.profiles AS p
  WHERE p.id = auth.uid();
$$;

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
    WHERE p.id = auth.uid()
      AND p.account_status = 'active'::public.account_status
  );
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles AS p
    WHERE p.id = auth.uid()
      AND p.role = 'super_admin'::public.user_role
      AND p.account_status = 'active'::public.account_status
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
    WHERE p.id = auth.uid()
      AND p.school_id = target_school_id
      AND p.account_status = 'active'::public.account_status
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
    WHERE p.id = auth.uid()
      AND p.school_id = target_school_id
      AND p.account_status = 'active'::public.account_status
      AND p.role IN (
        'teacher'::public.user_role,
        'counsellor'::public.user_role,
        'administrator'::public.user_role,
        'principal'::public.user_role
      )
  );
$$;

REVOKE ALL ON FUNCTION public.current_user_school_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.current_user_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.current_user_account_status() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.current_user_is_active() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_super_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_school_admin(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_school_staff(UUID) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.current_user_school_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_user_account_status() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_user_is_active() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_school_admin(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_school_staff(UUID) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Profile Privilege-Escalation & Tenant-Tampering Guard Trigger
-- ---------------------------------------------------------------------------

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
BEGIN
  actor_id := auth.uid();

  -- Allow direct migrations / service-role administrative operations where auth.uid() is NULL.
  IF actor_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT p.role, p.school_id, (p.account_status = 'active'::public.account_status)
  INTO actor_role, actor_school_id, actor_active
  FROM public.profiles AS p
  WHERE p.id = actor_id;

  IF NOT COALESCE(actor_active, false) THEN
    -- Inactive/pending/suspended users may only update their own display name.
    IF OLD.id <> actor_id THEN
      RAISE EXCEPTION 'Inactive accounts cannot modify other profiles.';
    END IF;
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.school_id IS DISTINCT FROM OLD.school_id
       OR NEW.account_status IS DISTINCT FROM OLD.account_status
       OR NEW.email IS DISTINCT FROM OLD.email THEN
      RAISE EXCEPTION 'Users cannot modify their role, school assignment, email, or account status.';
    END IF;
    RETURN NEW;
  END IF;

  -- Active super_admins can manage profiles across schools.
  IF actor_role = 'super_admin'::public.user_role THEN
    RETURN NEW;
  END IF;

  -- Non-super-admins can never modify a super_admin or assign the super_admin role.
  IF OLD.role = 'super_admin'::public.user_role OR NEW.role = 'super_admin'::public.user_role THEN
    RAISE EXCEPTION 'Super-admin privileges can only be managed by an active super_admin.';
  END IF;

  -- Non-super-admins can never move profiles across schools.
  IF NEW.school_id IS DISTINCT FROM OLD.school_id THEN
    RAISE EXCEPTION 'Users cannot change school_id directly.';
  END IF;

  -- Users updating their own profile cannot change role, school_id, account_status, or email.
  IF OLD.id = actor_id THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.account_status IS DISTINCT FROM OLD.account_status
       OR NEW.email IS DISTINCT FROM OLD.email THEN
      RAISE EXCEPTION 'Users cannot modify their own role, email, or account permissions.';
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

  RETURN NEW;
END;
$$;

CREATE TRIGGER profiles_guard_sensitive_fields
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_profile_sensitive_fields();

-- ---------------------------------------------------------------------------
-- 4. Enable Row Level Security
-- ---------------------------------------------------------------------------

ALTER TABLE public.schools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_years ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_enrollments ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- 5. RLS Policies: schools
-- ---------------------------------------------------------------------------

CREATE POLICY schools_select_own_or_super_admin
  ON public.schools
  FOR SELECT
  TO authenticated
  USING (
    public.is_super_admin()
    OR (
      public.current_user_is_active()
      AND id = public.current_user_school_id()
    )
  );

CREATE POLICY schools_insert_super_admin_only
  ON public.schools
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_super_admin());

CREATE POLICY schools_update_admin_or_super_admin
  ON public.schools
  FOR UPDATE
  TO authenticated
  USING (
    public.is_super_admin()
    OR public.is_school_admin(id)
  )
  WITH CHECK (
    public.is_super_admin()
    OR public.is_school_admin(id)
  );

CREATE POLICY schools_delete_super_admin_only
  ON public.schools
  FOR DELETE
  TO authenticated
  USING (public.is_super_admin());

-- ---------------------------------------------------------------------------
-- 6. RLS Policies: profiles
-- ---------------------------------------------------------------------------

CREATE POLICY profiles_select_scoped
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    id = auth.uid()
    OR public.is_super_admin()
    OR (
      school_id IS NOT NULL
      AND public.is_school_staff(school_id)
    )
  );

CREATE POLICY profiles_insert_admin_scoped
  ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_super_admin()
    OR (
      school_id IS NOT NULL
      AND public.is_school_admin(school_id)
      AND role <> 'super_admin'::public.user_role
      AND (
        role <> 'principal'::public.user_role
        OR public.current_user_role() = 'principal'::public.user_role
      )
    )
  );

CREATE POLICY profiles_update_self_or_admin_scoped
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (
    id = auth.uid()
    OR public.is_super_admin()
    OR (
      school_id IS NOT NULL
      AND public.is_school_admin(school_id)
      AND role <> 'super_admin'::public.user_role
    )
  )
  WITH CHECK (
    public.is_super_admin()
    OR (
      id = auth.uid()
      AND role = public.current_user_role()
      AND school_id IS NOT DISTINCT FROM public.current_user_school_id()
      AND account_status = public.current_user_account_status()
    )
    OR (
      id <> auth.uid()
      AND school_id IS NOT NULL
      AND public.is_school_admin(school_id)
      AND role <> 'super_admin'::public.user_role
    )
  );

CREATE POLICY profiles_delete_super_admin_only
  ON public.profiles
  FOR DELETE
  TO authenticated
  USING (public.is_super_admin());

-- ---------------------------------------------------------------------------
-- 7. RLS Policies: academic_years
-- ---------------------------------------------------------------------------

CREATE POLICY academic_years_select_school_member
  ON public.academic_years
  FOR SELECT
  TO authenticated
  USING (
    public.is_super_admin()
    OR (
      public.current_user_is_active()
      AND school_id = public.current_user_school_id()
    )
  );

CREATE POLICY academic_years_insert_school_admin
  ON public.academic_years
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_super_admin()
    OR public.is_school_admin(school_id)
  );

CREATE POLICY academic_years_update_school_admin
  ON public.academic_years
  FOR UPDATE
  TO authenticated
  USING (
    public.is_super_admin()
    OR public.is_school_admin(school_id)
  )
  WITH CHECK (
    public.is_super_admin()
    OR public.is_school_admin(school_id)
  );

CREATE POLICY academic_years_delete_school_admin
  ON public.academic_years
  FOR DELETE
  TO authenticated
  USING (
    public.is_super_admin()
    OR public.is_school_admin(school_id)
  );

-- ---------------------------------------------------------------------------
-- 8. RLS Policies: student_enrollments
-- ---------------------------------------------------------------------------

CREATE POLICY student_enrollments_select_scoped
  ON public.student_enrollments
  FOR SELECT
  TO authenticated
  USING (
    public.is_super_admin()
    OR public.is_school_staff(school_id)
    OR (
      public.current_user_is_active()
      AND student_id = auth.uid()
      AND school_id = public.current_user_school_id()
    )
  );

CREATE POLICY student_enrollments_insert_school_admin
  ON public.student_enrollments
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_super_admin()
    OR public.is_school_admin(school_id)
  );

CREATE POLICY student_enrollments_update_school_admin
  ON public.student_enrollments
  FOR UPDATE
  TO authenticated
  USING (
    public.is_super_admin()
    OR public.is_school_admin(school_id)
  )
  WITH CHECK (
    public.is_super_admin()
    OR public.is_school_admin(school_id)
  );

CREATE POLICY student_enrollments_delete_school_admin
  ON public.student_enrollments
  FOR DELETE
  TO authenticated
  USING (
    public.is_super_admin()
    OR public.is_school_admin(school_id)
  );

-- ---------------------------------------------------------------------------
-- 9. Atomic Academic Year Activation Helper (SECURITY INVOKER, RLS-Enforced)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_active_academic_year(
  target_school_id UUID,
  target_year_id UUID
)
RETURNS public.academic_years
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  activated_row public.academic_years;
BEGIN
  IF NOT (public.is_super_admin() OR public.is_school_admin(target_school_id)) THEN
    RAISE EXCEPTION 'Insufficient permissions to change the active academic year.';
  END IF;

  UPDATE public.academic_years
  SET is_active = false
  WHERE school_id = target_school_id
    AND is_active = true
    AND id <> target_year_id;

  UPDATE public.academic_years
  SET is_active = true
  WHERE id = target_year_id
    AND school_id = target_school_id
  RETURNING * INTO activated_row;

  IF activated_row.id IS NULL THEN
    RAISE EXCEPTION 'Academic year not found for the specified school.';
  END IF;

  RETURN activated_row;
END;
$$;

REVOKE ALL ON FUNCTION public.set_active_academic_year(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_active_academic_year(UUID, UUID) TO authenticated;

COMMIT;
