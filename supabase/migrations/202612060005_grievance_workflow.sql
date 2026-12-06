-- StandCore Schools: Grievance Workflow RLS Alignment, Grants, Triggers & Student Hash RPCs
-- Migration 0005: Aligns existing public.grievances & public.grievance_history with
-- app roles (administrator, principal, counsellor), grants privileges to authenticated/service_role,
-- enforces server-side sensitivity & initial history logging, and adds student hash-based anonymous read RPCs.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Grants & Anonymous Lockdown
-- ---------------------------------------------------------------------------

REVOKE ALL ON public.grievances FROM PUBLIC, anon;
REVOKE ALL ON public.grievance_history FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE ON public.grievances TO authenticated;
GRANT SELECT, INSERT ON public.grievance_history TO authenticated;

GRANT ALL ON public.grievances TO service_role;
GRANT ALL ON public.grievance_history TO service_role;

ALTER TABLE public.grievances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grievance_history ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- 2. Triggers: Sensitivity Enforcement, Anonymous Guard & Initial History
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.prepare_grievance_row()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.category IN (
    'bullying_harassment'::public.grievance_category,
    'teacher_related'::public.grievance_category
  ) THEN
    NEW.is_sensitive = true;
  END IF;

  IF NEW.is_anonymous = true THEN
    NEW.reporter_id = NULL;
  END IF;

  IF TG_OP = 'UPDATE' AND auth.uid() IS NOT NULL THEN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.school_id IS DISTINCT FROM OLD.school_id
       OR NEW.tracking_code IS DISTINCT FROM OLD.tracking_code
       OR NEW.title IS DISTINCT FROM OLD.title
       OR NEW.category IS DISTINCT FROM OLD.category
       OR NEW.description IS DISTINCT FROM OLD.description
       OR NEW.is_anonymous IS DISTINCT FROM OLD.is_anonymous
       OR NEW.reporter_id IS DISTINCT FROM OLD.reporter_id
       OR NEW.reporter_hash IS DISTINCT FROM OLD.reporter_hash THEN
      RAISE EXCEPTION 'Submitted grievance details and reporter identity fields are immutable.';
    END IF;
    NEW.updated_at = now();
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS grievances_prepare_row ON public.grievances;
CREATE TRIGGER grievances_prepare_row
  BEFORE INSERT OR UPDATE ON public.grievances
  FOR EACH ROW
  EXECUTE FUNCTION public.prepare_grievance_row();

CREATE OR REPLACE FUNCTION public.log_initial_grievance_history()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.grievance_history (
    grievance_id,
    changed_by,
    old_status,
    new_status,
    note
  )
  VALUES (
    NEW.id,
    NEW.reporter_id,
    NULL,
    NEW.status,
    CASE
      WHEN NEW.is_anonymous THEN 'Submitted anonymously via StandCore intake'
      ELSE 'Submitted via StandCore intake'
    END
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS grievances_log_initial_history ON public.grievances;
CREATE TRIGGER grievances_log_initial_history
  AFTER INSERT ON public.grievances
  FOR EACH ROW
  EXECUTE FUNCTION public.log_initial_grievance_history();

-- ---------------------------------------------------------------------------
-- 3. Role-Scoped RLS Policies for administrator, principal, counsellor
-- ---------------------------------------------------------------------------

-- Authorized administrators (non-sensitive queue only)
DROP POLICY IF EXISTS grievances_admin_read_non_sensitive ON public.grievances;
CREATE POLICY grievances_admin_read_non_sensitive
  ON public.grievances
  FOR SELECT
  TO authenticated
  USING (
    public.has_grievance_queue_access(school_id)
    AND public.current_user_role() = 'administrator'::public.user_role
    AND is_sensitive = false
  );

DROP POLICY IF EXISTS grievances_admin_update_non_sensitive ON public.grievances;
CREATE POLICY grievances_admin_update_non_sensitive
  ON public.grievances
  FOR UPDATE
  TO authenticated
  USING (
    public.has_grievance_queue_access(school_id)
    AND public.current_user_role() = 'administrator'::public.user_role
    AND is_sensitive = false
  )
  WITH CHECK (
    public.has_grievance_queue_access(school_id)
    AND public.current_user_role() = 'administrator'::public.user_role
    AND is_sensitive = false
  );

-- Authorized counsellors & principals (full school queue including sensitive cases)
DROP POLICY IF EXISTS grievances_counsellor_principal_read ON public.grievances;
CREATE POLICY grievances_counsellor_principal_read
  ON public.grievances
  FOR SELECT
  TO authenticated
  USING (
    public.has_grievance_queue_access(school_id)
    AND public.current_user_role() IN (
      'counsellor'::public.user_role,
      'principal'::public.user_role
    )
  );

DROP POLICY IF EXISTS grievances_counsellor_principal_update ON public.grievances;
CREATE POLICY grievances_counsellor_principal_update
  ON public.grievances
  FOR UPDATE
  TO authenticated
  USING (
    public.has_grievance_queue_access(school_id)
    AND public.current_user_role() IN (
      'counsellor'::public.user_role,
      'principal'::public.user_role
    )
  )
  WITH CHECK (
    public.has_grievance_queue_access(school_id)
    AND public.current_user_role() IN (
      'counsellor'::public.user_role,
      'principal'::public.user_role
    )
  );

-- Restrict direct history reads/inserts to authorized staff or own named grievances
DROP POLICY IF EXISTS "Read grievance history" ON public.grievance_history;
DROP POLICY IF EXISTS grievance_history_select_scoped ON public.grievance_history;
CREATE POLICY grievance_history_select_scoped
  ON public.grievance_history
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.grievances AS g
      WHERE g.id = grievance_id
        AND g.school_id = public.current_user_school_id()
        AND (
          g.reporter_id = auth.uid()
          OR (
            public.has_grievance_queue_access(g.school_id)
            AND (
              public.current_user_role() IN (
                'counsellor'::public.user_role,
                'principal'::public.user_role
              )
              OR (
                public.current_user_role() = 'administrator'::public.user_role
                AND g.is_sensitive = false
              )
            )
          )
        )
    )
  );

DROP POLICY IF EXISTS "Insert grievance history" ON public.grievance_history;
DROP POLICY IF EXISTS grievance_history_insert_staff_scoped ON public.grievance_history;
CREATE POLICY grievance_history_insert_staff_scoped
  ON public.grievance_history
  FOR INSERT
  TO authenticated
  WITH CHECK (
    changed_by = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.grievances AS g
      WHERE g.id = grievance_id
        AND public.has_grievance_queue_access(g.school_id)
        AND (
          public.current_user_role() IN (
            'counsellor'::public.user_role,
            'principal'::public.user_role
          )
          OR (
            public.current_user_role() = 'administrator'::public.user_role
            AND g.is_sensitive = false
          )
        )
    )
  );

-- ---------------------------------------------------------------------------
-- 4. Student Anonymous Read RPCs (scoped strictly to school + caller/hash)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_student_grievances(p_reporter_hash TEXT)
RETURNS SETOF public.grievances
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT g.*
  FROM public.grievances AS g
  WHERE public.current_user_is_active()
    AND g.school_id = public.current_user_school_id()
    AND (
      g.reporter_id = auth.uid()
      OR (
        g.is_anonymous = true
        AND char_length(trim(COALESCE(p_reporter_hash, ''))) = 64
        AND g.reporter_hash = p_reporter_hash
      )
    )
  ORDER BY g.created_at DESC;
$$;

CREATE OR REPLACE FUNCTION public.get_student_grievance_history(p_reporter_hash TEXT)
RETURNS SETOF public.grievance_history
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT h.*
  FROM public.grievance_history AS h
  INNER JOIN public.grievances AS g
    ON g.id = h.grievance_id
  WHERE public.current_user_is_active()
    AND g.school_id = public.current_user_school_id()
    AND (
      g.reporter_id = auth.uid()
      OR (
        g.is_anonymous = true
        AND char_length(trim(COALESCE(p_reporter_hash, ''))) = 64
        AND g.reporter_hash = p_reporter_hash
      )
    )
  ORDER BY h.created_at ASC;
$$;

REVOKE ALL ON FUNCTION public.get_student_grievances(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_student_grievance_history(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_student_grievances(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_student_grievance_history(TEXT) TO authenticated;

COMMIT;
