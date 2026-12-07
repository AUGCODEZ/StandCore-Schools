-- StandCore Schools: Phase 1 Central App Feedback Centre Schema, Super Admin Isolation & Storage Policies
-- Migration 0006:
--   1. Reconciles platform Super Admin gating via profiles.is_super_admin + is_platform_super_admin()
--      without altering any campus grievance or school_id RLS policies.
--   2. Hardens guard_profile_sensitive_fields & profiles update policy against is_super_admin escalation.
--   3. Creates feedback enums and tables: app_feedback, feedback_replies, feedback_votes, feedback_attachments.
--   4. Provisions private storage bucket 'feedback-attachments' with MIME/size caps and object RLS.
--   5. Provides cross-tenant anonymized feed RPC get_app_feedback_feed() that never exposes other users' school_id or PII.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Reconcile Platform Super Admin Flag Without Altering Grievance RLS
-- ---------------------------------------------------------------------------

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_super_admin BOOLEAN NOT NULL DEFAULT false;

-- Backfill existing platform super_admin role accounts deterministically.
UPDATE public.profiles
SET is_super_admin = true
WHERE role = 'super_admin'::public.user_role
  AND is_super_admin = false;

CREATE INDEX IF NOT EXISTS profiles_is_super_admin_idx
  ON public.profiles (id)
  WHERE is_super_admin = true;

-- Dedicated platform-level Super Admin check used exclusively by Feedback Centre policies.
-- Existing public.is_super_admin() and public.has_grievance_queue_access() remain untouched.
CREATE OR REPLACE FUNCTION public.is_platform_super_admin()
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
      AND p.is_super_admin = true
  );
$$;

CREATE OR REPLACE FUNCTION public.current_user_is_super_admin_flag()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    (
      SELECT p.is_super_admin
      FROM public.profiles AS p
      WHERE p.id = auth.uid()
    ),
    false
  );
$$;

REVOKE ALL ON FUNCTION public.is_platform_super_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.current_user_is_super_admin_flag() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_platform_super_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_user_is_super_admin_flag() TO authenticated;

-- Extend profile guard trigger to prevent tampering with is_super_admin.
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

-- Tighten profiles RLS update WITH CHECK so school admins / self updates cannot set is_super_admin = true.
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
      AND is_super_admin = false
    )
  )
  WITH CHECK (
    public.is_super_admin()
    OR (
      id = auth.uid()
      AND role = public.current_user_role()
      AND school_id IS NOT DISTINCT FROM public.current_user_school_id()
      AND account_status = public.current_user_account_status()
      AND is_super_admin = public.current_user_is_super_admin_flag()
    )
    OR (
      id <> auth.uid()
      AND school_id IS NOT NULL
      AND public.is_school_admin(school_id)
      AND role <> 'super_admin'::public.user_role
      AND is_super_admin = false
    )
  );

-- ---------------------------------------------------------------------------
-- 2. Feedback Centre Enums
-- ---------------------------------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'feedback_category') THEN
    CREATE TYPE public.feedback_category AS ENUM (
      'bug_report',
      'feature_request',
      'ui_improvement',
      'general_feedback'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'feedback_status') THEN
    CREATE TYPE public.feedback_status AS ENUM (
      'open',
      'under_review',
      'planned',
      'in_progress',
      'resolved'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'feedback_priority') THEN
    CREATE TYPE public.feedback_priority AS ENUM (
      'low',
      'medium',
      'high',
      'critical'
    );
  END IF;
END
$$;

-- ---------------------------------------------------------------------------
-- 3. Feedback Centre Sequence & Tables
-- ---------------------------------------------------------------------------

CREATE SEQUENCE IF NOT EXISTS public.app_feedback_tracking_seq
  START WITH 1001
  INCREMENT BY 1;

CREATE TABLE IF NOT EXISTS public.app_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tracking_code TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  school_id UUID REFERENCES public.schools (id) ON DELETE SET NULL,
  submitter_role TEXT NOT NULL DEFAULT 'Verified User',
  category public.feedback_category NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  rating SMALLINT,
  status public.feedback_status NOT NULL DEFAULT 'open',
  priority public.feedback_priority NOT NULL DEFAULT 'medium',
  upvote_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT app_feedback_tracking_code_format CHECK (tracking_code ~ '^FB-[0-9]{4,}$'),
  CONSTRAINT app_feedback_title_length CHECK (char_length(trim(title)) BETWEEN 3 AND 160),
  CONSTRAINT app_feedback_description_length CHECK (char_length(trim(description)) BETWEEN 5 AND 4000),
  CONSTRAINT app_feedback_rating_range CHECK (rating IS NULL OR (rating >= 1 AND rating <= 5)),
  CONSTRAINT app_feedback_upvote_nonnegative CHECK (upvote_count >= 0)
);

CREATE TABLE IF NOT EXISTS public.feedback_replies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  feedback_id UUID NOT NULL REFERENCES public.app_feedback (id) ON DELETE CASCADE,
  responder_id UUID NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  is_official BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT feedback_replies_body_length CHECK (char_length(trim(body)) BETWEEN 2 AND 3000)
);

CREATE TABLE IF NOT EXISTS public.feedback_votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  feedback_id UUID NOT NULL REFERENCES public.app_feedback (id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT feedback_votes_one_per_user UNIQUE (feedback_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.feedback_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  feedback_id UUID NOT NULL REFERENCES public.app_feedback (id) ON DELETE CASCADE,
  uploader_id UUID NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  storage_path TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT feedback_attachments_mime_allowed CHECK (
    mime_type IN ('image/png', 'image/jpeg', 'image/webp')
  ),
  CONSTRAINT feedback_attachments_size_limit CHECK (size_bytes > 0 AND size_bytes <= 5242880),
  CONSTRAINT feedback_attachments_path_not_blank CHECK (char_length(trim(storage_path)) > 0)
);

-- ---------------------------------------------------------------------------
-- 4. Indexes
-- ---------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS app_feedback_category_status_idx
  ON public.app_feedback (category, status, created_at DESC);

CREATE INDEX IF NOT EXISTS app_feedback_user_created_idx
  ON public.app_feedback (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS feedback_replies_feedback_created_idx
  ON public.feedback_replies (feedback_id, created_at ASC);

CREATE INDEX IF NOT EXISTS feedback_votes_user_feedback_idx
  ON public.feedback_votes (user_id, feedback_id);

CREATE INDEX IF NOT EXISTS feedback_attachments_feedback_idx
  ON public.feedback_attachments (feedback_id, created_at ASC);

-- ---------------------------------------------------------------------------
-- 5. Triggers: Immutable Submitter Fields, Role Snapshot, Upvote Sync
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.prepare_app_feedback_row()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  caller_role public.user_role;
  caller_school UUID;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF auth.uid() IS NOT NULL THEN
      SELECT p.role, p.school_id
      INTO caller_role, caller_school
      FROM public.profiles AS p
      WHERE p.id = auth.uid();

      NEW.user_id = auth.uid();
      NEW.school_id = caller_school;
      NEW.submitter_role = CASE caller_role
        WHEN 'student'::public.user_role THEN 'Student'
        WHEN 'teacher'::public.user_role THEN 'Teacher'
        WHEN 'administrator'::public.user_role THEN 'Administrator'
        WHEN 'principal'::public.user_role THEN 'Principal'
        WHEN 'counsellor'::public.user_role THEN 'Counsellor'
        WHEN 'super_admin'::public.user_role THEN 'StandCore Team'
        ELSE 'Verified User'
      END;
    END IF;
    NEW.tracking_code = 'FB-' || nextval('public.app_feedback_tracking_seq')::text;
    NEW.status = 'open'::public.feedback_status;
    NEW.priority = 'medium'::public.feedback_priority;
    NEW.upvote_count = 0;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND auth.uid() IS NOT NULL THEN
    -- Prevent altering user identity, tracking code, telemetry counters, or original submission metadata during triage.
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.tracking_code IS DISTINCT FROM OLD.tracking_code
       OR NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.school_id IS DISTINCT FROM OLD.school_id
       OR NEW.submitter_role IS DISTINCT FROM OLD.submitter_role
       OR NEW.category IS DISTINCT FROM OLD.category
       OR NEW.title IS DISTINCT FROM OLD.title
       OR NEW.description IS DISTINCT FROM OLD.description
       OR NEW.rating IS DISTINCT FROM OLD.rating
       OR (
         NEW.upvote_count IS DISTINCT FROM OLD.upvote_count
         AND NOT (
           pg_trigger_depth() >= 2
           AND current_setting('app.feedback_vote_sync', true) = 'true'
         )
       ) THEN
      RAISE EXCEPTION 'Only status and priority may be updated on submitted feedback.';
    END IF;
    NEW.updated_at = now();
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS app_feedback_prepare_row ON public.app_feedback;
CREATE TRIGGER app_feedback_prepare_row
  BEFORE INSERT OR UPDATE ON public.app_feedback
  FOR EACH ROW
  EXECUTE FUNCTION public.prepare_app_feedback_row();

CREATE OR REPLACE FUNCTION public.sync_feedback_upvote_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target_id UUID;
BEGIN
  target_id := COALESCE(NEW.feedback_id, OLD.feedback_id);
  PERFORM set_config('app.feedback_vote_sync', 'true', true);
  UPDATE public.app_feedback
  SET upvote_count = (
    SELECT COUNT(*)::INTEGER
    FROM public.feedback_votes AS v
    WHERE v.feedback_id = target_id
  )
  WHERE id = target_id;
  PERFORM set_config('app.feedback_vote_sync', 'false', true);
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS feedback_votes_sync_count ON public.feedback_votes;
CREATE TRIGGER feedback_votes_sync_count
  AFTER INSERT OR DELETE ON public.feedback_votes
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_feedback_upvote_count();

-- ---------------------------------------------------------------------------
-- 6. Visibility Helper & Row Level Security
-- ---------------------------------------------------------------------------

-- Category-specific visibility:
--   * feature_request & ui_improvement: platform-wide visible to active authenticated users
--   * bug_report & general_feedback: private to submitter (user_id = auth.uid()) and Platform Super Admins (is_super_admin = true)
CREATE OR REPLACE FUNCTION public.can_view_feedback_item(
  target_category public.feedback_category,
  target_user_id UUID
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    public.current_user_is_active()
    AND (
      public.is_platform_super_admin()
      OR target_user_id = auth.uid()
      OR target_category IN (
        'feature_request'::public.feedback_category,
        'ui_improvement'::public.feedback_category
      )
    );
$$;

REVOKE ALL ON FUNCTION public.can_view_feedback_item(public.feedback_category, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_view_feedback_item(public.feedback_category, UUID) TO authenticated;

REVOKE ALL ON public.app_feedback FROM PUBLIC, anon;
REVOKE ALL ON public.feedback_replies FROM PUBLIC, anon;
REVOKE ALL ON public.feedback_votes FROM PUBLIC, anon;
REVOKE ALL ON public.feedback_attachments FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE ON public.app_feedback TO authenticated;
GRANT SELECT, INSERT ON public.feedback_replies TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.feedback_votes TO authenticated;
GRANT SELECT, INSERT ON public.feedback_attachments TO authenticated;

GRANT ALL ON public.app_feedback TO service_role;
GRANT ALL ON public.feedback_replies TO service_role;
GRANT ALL ON public.feedback_votes TO service_role;
GRANT ALL ON public.feedback_attachments TO service_role;

ALTER TABLE public.app_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feedback_replies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feedback_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feedback_attachments ENABLE ROW LEVEL SECURITY;

-- app_feedback policies
DROP POLICY IF EXISTS app_feedback_select_scoped ON public.app_feedback;
CREATE POLICY app_feedback_select_scoped
  ON public.app_feedback
  FOR SELECT
  TO authenticated
  USING (public.can_view_feedback_item(category, user_id));

DROP POLICY IF EXISTS app_feedback_insert_authenticated ON public.app_feedback;
CREATE POLICY app_feedback_insert_authenticated
  ON public.app_feedback
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_is_active()
    AND user_id = auth.uid()
    AND status = 'open'::public.feedback_status
    AND priority = 'medium'::public.feedback_priority
    AND upvote_count = 0
  );

DROP POLICY IF EXISTS app_feedback_update_super_admin_only ON public.app_feedback;
CREATE POLICY app_feedback_update_super_admin_only
  ON public.app_feedback
  FOR UPDATE
  TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

-- feedback_replies policies (Official StandCore Team replies strictly restricted to is_super_admin = true)
DROP POLICY IF EXISTS feedback_replies_select_scoped ON public.feedback_replies;
CREATE POLICY feedback_replies_select_scoped
  ON public.feedback_replies
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.app_feedback AS f
      WHERE f.id = feedback_id
        AND public.can_view_feedback_item(f.category, f.user_id)
    )
  );

DROP POLICY IF EXISTS feedback_replies_insert_super_admin_only ON public.feedback_replies;
CREATE POLICY feedback_replies_insert_super_admin_only
  ON public.feedback_replies
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_platform_super_admin()
    AND responder_id = auth.uid()
    AND is_official = true
  );

-- feedback_votes policies (1 per user enforced via unique index + auth.uid() check)
DROP POLICY IF EXISTS feedback_votes_select_own_or_super_admin ON public.feedback_votes;
CREATE POLICY feedback_votes_select_own_or_super_admin
  ON public.feedback_votes
  FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_platform_super_admin()
  );

DROP POLICY IF EXISTS feedback_votes_insert_scoped ON public.feedback_votes;
CREATE POLICY feedback_votes_insert_scoped
  ON public.feedback_votes
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_is_active()
    AND user_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.app_feedback AS f
      WHERE f.id = feedback_id
        AND public.can_view_feedback_item(f.category, f.user_id)
    )
  );

DROP POLICY IF EXISTS feedback_votes_delete_own ON public.feedback_votes;
CREATE POLICY feedback_votes_delete_own
  ON public.feedback_votes
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

-- feedback_attachments policies
DROP POLICY IF EXISTS feedback_attachments_select_scoped ON public.feedback_attachments;
CREATE POLICY feedback_attachments_select_scoped
  ON public.feedback_attachments
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.app_feedback AS f
      WHERE f.id = feedback_id
        AND public.can_view_feedback_item(f.category, f.user_id)
    )
  );

DROP POLICY IF EXISTS feedback_attachments_insert_own ON public.feedback_attachments;
CREATE POLICY feedback_attachments_insert_own
  ON public.feedback_attachments
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_user_is_active()
    AND uploader_id = auth.uid()
    AND storage_path LIKE (auth.uid()::text || '/%')
    AND EXISTS (
      SELECT 1
      FROM public.app_feedback AS f
      WHERE f.id = feedback_id
        AND f.user_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- 7. Private Storage Bucket & Storage Object Policies
-- ---------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'feedback-attachments',
  'feedback-attachments',
  false,
  5242880,
  ARRAY['image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS feedback_storage_insert_own ON storage.objects;
CREATE POLICY feedback_storage_insert_own
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'feedback-attachments'
    AND public.current_user_is_active()
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS feedback_storage_select_scoped ON storage.objects;
CREATE POLICY feedback_storage_select_scoped
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'feedback-attachments'
    AND public.current_user_is_active()
    AND (
      public.is_platform_super_admin()
      OR (storage.foldername(name))[1] = auth.uid()::text
      OR EXISTS (
        SELECT 1
        FROM public.feedback_attachments AS fa
        INNER JOIN public.app_feedback AS f
          ON f.id = fa.feedback_id
        WHERE fa.storage_path = name
          AND public.can_view_feedback_item(f.category, f.user_id)
      )
    )
  );

DROP POLICY IF EXISTS feedback_storage_delete_own_or_super_admin ON storage.objects;
CREATE POLICY feedback_storage_delete_own_or_super_admin
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'feedback-attachments'
    AND (
      public.is_platform_super_admin()
      OR (storage.foldername(name))[1] = auth.uid()::text
    )
  );

-- ---------------------------------------------------------------------------
-- 8. Privacy-Safe Central Feed RPC (Zero Cross-School Identity Exposure)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_app_feedback_feed()
RETURNS TABLE (
  id UUID,
  tracking_code TEXT,
  category public.feedback_category,
  title TEXT,
  description TEXT,
  rating SMALLINT,
  status public.feedback_status,
  priority public.feedback_priority,
  upvote_count INTEGER,
  submitter_role TEXT,
  is_mine BOOLEAN,
  has_voted BOOLEAN,
  school_code TEXT,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    f.id,
    f.tracking_code,
    f.category,
    f.title,
    f.description,
    f.rating,
    f.status,
    f.priority,
    f.upvote_count,
    f.submitter_role,
    (f.user_id = auth.uid()) AS is_mine,
    EXISTS (
      SELECT 1
      FROM public.feedback_votes AS v
      WHERE v.feedback_id = f.id
        AND v.user_id = auth.uid()
    ) AS has_voted,
    CASE
      WHEN public.is_platform_super_admin() OR f.user_id = auth.uid() THEN s.school_code
      ELSE NULL
    END AS school_code,
    f.created_at,
    f.updated_at
  FROM public.app_feedback AS f
  LEFT JOIN public.schools AS s
    ON s.id = f.school_id
  WHERE public.can_view_feedback_item(f.category, f.user_id)
  ORDER BY f.upvote_count DESC, f.created_at DESC;
$$;

REVOKE ALL ON FUNCTION public.get_app_feedback_feed() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_app_feedback_feed() TO authenticated;

COMMIT;
