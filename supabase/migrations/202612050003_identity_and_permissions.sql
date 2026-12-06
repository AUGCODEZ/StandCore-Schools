-- StandCore Schools: Identity Identifiers & Explicit Grievance Permission Controls
-- Migration 0003: Adds school-issued user identifiers, explicit grievance queue permission flag,
-- and extends profile security guards without weakening existing RLS policies.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Extend public.profiles for School-Issued IDs & Explicit Permissions
-- ---------------------------------------------------------------------------

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS school_user_id TEXT,
  ADD COLUMN IF NOT EXISTS can_access_grievances BOOLEAN NOT NULL DEFAULT false;

-- Normalize blank school_user_id values and prevent invalid characters.
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_school_user_id_format CHECK (
    school_user_id IS NULL
    OR school_user_id ~ '^[A-Za-z0-9._-]{2,64}$'
  );

-- Students and teachers must never hold school-wide grievance queue access.
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_grievance_access_role_check CHECK (
    NOT (
      can_access_grievances = true
      AND role IN ('student'::public.user_role, 'teacher'::public.user_role)
    )
  );

-- Enforce unique school-issued user IDs per school when assigned.
CREATE UNIQUE INDEX IF NOT EXISTS profiles_school_user_id_unique_idx
  ON public.profiles (school_id, lower(school_user_id))
  WHERE school_id IS NOT NULL AND school_user_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 2. Explicit Grievance Queue Permission Helper (for future grievance RLS)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.has_grievance_queue_access(target_school_id UUID)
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
      AND (
        (
          p.role = 'super_admin'::public.user_role
          AND p.can_access_grievances = true
        )
        OR (
          p.school_id = target_school_id
          AND p.can_access_grievances = true
          AND p.role IN (
            'counsellor'::public.user_role,
            'administrator'::public.user_role,
            'principal'::public.user_role
          )
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.has_grievance_queue_access(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_grievance_queue_access(UUID) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Strengthen Profile Update Guard Trigger for New Identity & Permission Columns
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
    IF OLD.id <> actor_id THEN
      RAISE EXCEPTION 'Inactive accounts cannot modify other profiles.';
    END IF;
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.school_id IS DISTINCT FROM OLD.school_id
       OR NEW.school_user_id IS DISTINCT FROM OLD.school_user_id
       OR NEW.can_access_grievances IS DISTINCT FROM OLD.can_access_grievances
       OR NEW.account_status IS DISTINCT FROM OLD.account_status
       OR NEW.email IS DISTINCT FROM OLD.email THEN
      RAISE EXCEPTION 'Users cannot modify their role, school assignment, identifiers, permissions, email, or account status.';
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

  -- Users updating their own profile cannot change role, school_id, school_user_id,
  -- can_access_grievances, account_status, or email.
  IF OLD.id = actor_id THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.school_user_id IS DISTINCT FROM OLD.school_user_id
       OR NEW.can_access_grievances IS DISTINCT FROM OLD.can_access_grievances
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

-- ---------------------------------------------------------------------------
-- 4. Tighten RLS WITH CHECK on Self Profile Updates for New Protected Columns
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS profiles_update_self_or_admin_scoped ON public.profiles;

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

COMMIT;
