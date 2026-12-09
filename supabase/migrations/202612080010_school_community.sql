-- StandCore Schools: Discord-Inspired Multi-Channel School Community, Dynamic Channels,
-- Slow Mode, Read-Only Enforcement, Counter Triggers, RLS & Realtime
-- Migration 0010

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Tables: community_channels, community_threads, community_thread_supports, community_replies
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.community_channels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES public.schools (id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  category TEXT NOT NULL DEFAULT 'Campus',
  is_read_only BOOLEAN NOT NULL DEFAULT false,
  slow_mode_seconds INTEGER NOT NULL DEFAULT 0,
  position_index INTEGER NOT NULL DEFAULT 0,
  created_by UUID REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT community_channels_slug_format CHECK (slug ~ '^[a-z0-9-]{2,48}$'),
  CONSTRAINT community_channels_name_length CHECK (char_length(trim(name)) BETWEEN 2 AND 48),
  CONSTRAINT community_channels_category_not_blank CHECK (char_length(trim(category)) BETWEEN 2 AND 40),
  CONSTRAINT community_channels_slow_mode_range CHECK (slow_mode_seconds >= 0 AND slow_mode_seconds <= 3600),
  CONSTRAINT community_channels_school_slug_unique UNIQUE (school_id, slug)
);

CREATE TABLE IF NOT EXISTS public.community_threads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES public.schools (id) ON DELETE CASCADE,
  channel_id UUID NOT NULL REFERENCES public.community_channels (id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  author_school_user_id TEXT NOT NULL,
  author_role public.user_role NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  is_pinned BOOLEAN NOT NULL DEFAULT false,
  is_locked BOOLEAN NOT NULL DEFAULT false,
  is_hidden BOOLEAN NOT NULL DEFAULT false,
  support_count INTEGER NOT NULL DEFAULT 0,
  reply_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT community_threads_title_length CHECK (char_length(trim(title)) BETWEEN 2 AND 160),
  CONSTRAINT community_threads_body_length CHECK (char_length(trim(body)) BETWEEN 2 AND 4000),
  CONSTRAINT community_threads_support_nonnegative CHECK (support_count >= 0),
  CONSTRAINT community_threads_reply_nonnegative CHECK (reply_count >= 0)
);

CREATE TABLE IF NOT EXISTS public.community_thread_supports (
  thread_id UUID NOT NULL REFERENCES public.community_threads (id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  school_id UUID NOT NULL REFERENCES public.schools (id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (thread_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.community_replies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id UUID NOT NULL REFERENCES public.community_threads (id) ON DELETE CASCADE,
  school_id UUID NOT NULL REFERENCES public.schools (id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  author_school_user_id TEXT NOT NULL,
  author_role public.user_role NOT NULL,
  body TEXT NOT NULL,
  is_hidden BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT community_replies_body_length CHECK (char_length(trim(body)) BETWEEN 1 AND 3000)
);

-- ---------------------------------------------------------------------------
-- 2. Indexes
-- ---------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS community_channels_school_order_idx
  ON public.community_channels (school_id, position_index ASC, created_at ASC);

CREATE INDEX IF NOT EXISTS community_threads_channel_order_idx
  ON public.community_threads (school_id, channel_id, is_pinned DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS community_threads_school_author_idx
  ON public.community_threads (school_id, author_id, created_at DESC);

CREATE INDEX IF NOT EXISTS community_thread_supports_user_idx
  ON public.community_thread_supports (user_id, thread_id);

CREATE INDEX IF NOT EXISTS community_thread_supports_school_idx
  ON public.community_thread_supports (school_id, thread_id);

CREATE INDEX IF NOT EXISTS community_replies_thread_created_idx
  ON public.community_replies (thread_id, created_at ASC);

CREATE INDEX IF NOT EXISTS community_replies_school_thread_idx
  ON public.community_replies (school_id, thread_id);

-- ---------------------------------------------------------------------------
-- 3. Default Channel Provisioner Trigger & Existing School Backfill
--    (Zero fake/placeholder threads are created.)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.provision_default_community_channels(target_school_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.community_channels (
    school_id,
    slug,
    name,
    description,
    category,
    is_read_only,
    slow_mode_seconds,
    position_index
  )
  VALUES
    (
      target_school_id,
      'general',
      'general',
      'School-wide announcements & chat',
      'Campus',
      false,
      0,
      0
    ),
    (
      target_school_id,
      'academics',
      'academics',
      'Study groups & coursework',
      'Campus',
      false,
      0,
      1
    ),
    (
      target_school_id,
      'suggestions',
      'suggestions',
      'Campus feedback',
      'Campus',
      false,
      0,
      2
    ),
    (
      target_school_id,
      'clubs',
      'clubs',
      'Student clubs & activities',
      'Classes & Clubs',
      false,
      0,
      3
    )
  ON CONFLICT (school_id, slug) DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION public.handle_new_school_community_channels()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.provision_default_community_channels(NEW.id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS schools_provision_community_channels ON public.schools;
CREATE TRIGGER schools_provision_community_channels
  AFTER INSERT ON public.schools
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_school_community_channels();

-- Backfill default channels for all existing campuses (e.g., SCH-TEST, SCH-SPS).
DO $$
DECLARE
  existing_school RECORD;
BEGIN
  FOR existing_school IN
    SELECT s.id FROM public.schools AS s
  LOOP
    PERFORM public.provision_default_community_channels(existing_school.id);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 4. Security Helpers (Isolation, Moderation, Read-Only & Slow Mode Checks)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_community_moderator(target_school_id UUID)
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
          p.school_id = target_school_id
          AND s.id IS NOT NULL
          AND s.status <> 'suspended'::public.school_status
          AND p.role IN (
            'teacher'::public.user_role,
            'administrator'::public.user_role,
            'principal'::public.user_role
          )
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.can_access_community_school(target_school_id UUID)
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
      OR public.current_user_role() = 'super_admin'::public.user_role
      OR target_school_id = public.current_user_school_id()
    );
$$;

CREATE OR REPLACE FUNCTION public.can_post_in_community_channel(
  target_channel_id UUID,
  target_school_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  ch RECORD;
  last_post_at TIMESTAMPTZ;
BEGIN
  SELECT c.id, c.school_id, c.is_read_only, c.slow_mode_seconds
  INTO ch
  FROM public.community_channels AS c
  WHERE c.id = target_channel_id;

  IF ch.id IS NULL OR ch.school_id IS DISTINCT FROM target_school_id THEN
    RETURN false;
  END IF;

  IF NOT public.can_access_community_school(ch.school_id) THEN
    RETURN false;
  END IF;

  -- Staff moderators bypass read-only and slow-mode checks.
  IF public.is_community_moderator(ch.school_id) THEN
    RETURN true;
  END IF;

  IF ch.is_read_only THEN
    RETURN false;
  END IF;

  IF COALESCE(ch.slow_mode_seconds, 0) > 0 THEN
    SELECT MAX(t.created_at)
    INTO last_post_at
    FROM public.community_threads AS t
    WHERE t.channel_id = ch.id
      AND t.author_id = auth.uid();

    IF last_post_at IS NOT NULL
       AND last_post_at + make_interval(secs => ch.slow_mode_seconds) > now() THEN
      RETURN false;
    END IF;
  END IF;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.provision_default_community_channels(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.is_community_moderator(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_access_community_school(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_post_in_community_channel(UUID, UUID) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.is_community_moderator(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_community_school(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_post_in_community_channel(UUID, UUID) TO authenticated;

-- ---------------------------------------------------------------------------
-- 5. Server Integrity, Read-Only / Slow Mode Guard & Counter Sync Triggers
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.prepare_community_channel_row()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  normalized_slug TEXT;
BEGIN
  normalized_slug := regexp_replace(
    lower(COALESCE(NULLIF(trim(NEW.slug), ''), trim(NEW.name))),
    '[^a-z0-9-]+',
    '-',
    'g'
  );
  normalized_slug := trim(BOTH '-' FROM normalized_slug);

  IF normalized_slug !~ '^[a-z0-9-]{2,48}$' THEN
    RAISE EXCEPTION 'Channel slug must be 2-48 lowercase letters, numbers, or hyphens.';
  END IF;

  NEW.slug = normalized_slug;
  NEW.name = trim(NEW.name);
  NEW.category = COALESCE(NULLIF(trim(NEW.category), ''), 'Campus');
  NEW.slow_mode_seconds = GREATEST(0, LEAST(COALESCE(NEW.slow_mode_seconds, 0), 3600));

  IF TG_OP = 'INSERT' AND auth.uid() IS NOT NULL THEN
    IF NOT public.is_community_moderator(NEW.school_id) THEN
      RAISE EXCEPTION 'Only teachers, administrators, principals, or super_admins may create channels.';
    END IF;
    NEW.created_by = auth.uid();
  END IF;

  IF TG_OP = 'UPDATE' AND auth.uid() IS NOT NULL THEN
    IF NOT public.is_community_moderator(OLD.school_id) THEN
      RAISE EXCEPTION 'Only teachers, administrators, principals, or super_admins may edit channels.';
    END IF;
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.school_id IS DISTINCT FROM OLD.school_id
       OR NEW.created_by IS DISTINCT FROM OLD.created_by
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Channel ownership and tenant fields are immutable.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS community_channels_prepare_row ON public.community_channels;
CREATE TRIGGER community_channels_prepare_row
  BEFORE INSERT OR UPDATE ON public.community_channels
  FOR EACH ROW
  EXECUTE FUNCTION public.prepare_community_channel_row();

CREATE OR REPLACE FUNCTION public.prepare_community_thread_row()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  caller_school_id UUID;
  caller_name TEXT;
  caller_user_id TEXT;
  caller_role public.user_role;
  caller_status public.account_status;
  caller_super BOOLEAN;
  target_channel RECORD;
  last_post_at TIMESTAMPTZ;
  remaining_secs INTEGER;
  school_is_suspended BOOLEAN;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT c.id, c.school_id, c.is_read_only, c.slow_mode_seconds
    INTO target_channel
    FROM public.community_channels AS c
    WHERE c.id = NEW.channel_id;

    IF target_channel.id IS NULL THEN
      RAISE EXCEPTION 'Selected channel does not exist.';
    END IF;

    IF auth.uid() IS NOT NULL THEN
      SELECT
        p.school_id,
        p.full_name,
        p.school_user_id,
        p.role,
        p.account_status,
        p.is_super_admin
      INTO
        caller_school_id,
        caller_name,
        caller_user_id,
        caller_role,
        caller_status,
        caller_super
      FROM public.profiles AS p
      WHERE p.id = auth.uid();

      IF caller_status IS DISTINCT FROM 'active'::public.account_status THEN
        RAISE EXCEPTION 'Only active accounts may post in School Community.';
      END IF;

      IF NOT (caller_super = true OR caller_role = 'super_admin'::public.user_role) THEN
        IF caller_school_id IS NULL OR caller_school_id IS DISTINCT FROM target_channel.school_id THEN
          RAISE EXCEPTION 'Cross-school channel posting is not permitted.';
        END IF;
      END IF;

      NEW.author_id = auth.uid();
      NEW.school_id = target_channel.school_id;

      SELECT (s.status = 'suspended'::public.school_status)
      INTO school_is_suspended
      FROM public.schools AS s
      WHERE s.id = NEW.school_id;

      IF COALESCE(school_is_suspended, true)
         AND NOT (caller_super = true OR caller_role = 'super_admin'::public.user_role) THEN
        RAISE EXCEPTION 'School Community is unavailable while this campus is suspended.';
      END IF;

      -- Enforce read-only & slow-mode for non-staff accounts.
      IF NOT public.is_community_moderator(NEW.school_id) THEN
        IF target_channel.is_read_only THEN
          RAISE EXCEPTION 'This channel is staff-only read-only. Students may reply to existing unlocked threads.';
        END IF;

        IF COALESCE(target_channel.slow_mode_seconds, 0) > 0 THEN
          SELECT MAX(t.created_at)
          INTO last_post_at
          FROM public.community_threads AS t
          WHERE t.channel_id = NEW.channel_id
            AND t.author_id = auth.uid();

          IF last_post_at IS NOT NULL
             AND last_post_at + make_interval(secs => target_channel.slow_mode_seconds) > now() THEN
            remaining_secs := GREATEST(
              1,
              CEIL(
                EXTRACT(
                  EPOCH FROM (
                    (last_post_at + make_interval(secs => target_channel.slow_mode_seconds)) - now()
                  )
                )
              )::INTEGER
            );
            RAISE EXCEPTION 'Slow mode active: please wait % seconds before posting again.', remaining_secs;
          END IF;
        END IF;

        NEW.is_pinned = false;
        NEW.is_locked = false;
        NEW.is_hidden = false;
      END IF;

      NEW.author_name = COALESCE(NULLIF(trim(caller_name), ''), 'Campus Member');
      NEW.author_school_user_id = COALESCE(
        NULLIF(trim(caller_user_id), ''),
        upper(caller_role::text)
      );
      NEW.author_role = caller_role;
    ELSE
      NEW.school_id = target_channel.school_id;
    END IF;

    NEW.support_count = 0;
    NEW.reply_count = 0;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND auth.uid() IS NOT NULL THEN
    IF pg_trigger_depth() >= 2
       AND current_setting('app.community_counter_sync', true) = 'true' THEN
      RETURN NEW;
    END IF;

    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.school_id IS DISTINCT FROM OLD.school_id
       OR NEW.channel_id IS DISTINCT FROM OLD.channel_id
       OR NEW.author_id IS DISTINCT FROM OLD.author_id
       OR NEW.author_name IS DISTINCT FROM OLD.author_name
       OR NEW.author_school_user_id IS DISTINCT FROM OLD.author_school_user_id
       OR NEW.author_role IS DISTINCT FROM OLD.author_role
       OR NEW.support_count IS DISTINCT FROM OLD.support_count
       OR NEW.reply_count IS DISTINCT FROM OLD.reply_count THEN
      RAISE EXCEPTION 'Thread identity, channel, and counter fields cannot be altered directly.';
    END IF;

    IF NOT public.is_community_moderator(OLD.school_id) THEN
      IF OLD.author_id IS DISTINCT FROM auth.uid() THEN
        RAISE EXCEPTION 'Insufficient permissions to modify this thread.';
      END IF;
      IF NEW.is_pinned IS DISTINCT FROM OLD.is_pinned
         OR NEW.is_locked IS DISTINCT FROM OLD.is_locked THEN
        RAISE EXCEPTION 'Only faculty or school leadership may pin or lock threads.';
      END IF;
      IF OLD.is_hidden = true AND NEW.is_hidden = false THEN
        RAISE EXCEPTION 'Only faculty or school leadership may restore hidden threads.';
      END IF;
    END IF;

    NEW.updated_at = now();
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS community_threads_prepare_row ON public.community_threads;
CREATE TRIGGER community_threads_prepare_row
  BEFORE INSERT OR UPDATE ON public.community_threads
  FOR EACH ROW
  EXECUTE FUNCTION public.prepare_community_thread_row();

CREATE OR REPLACE FUNCTION public.prepare_community_support_row()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  parent_school_id UUID;
  parent_hidden BOOLEAN;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    SELECT t.school_id, t.is_hidden
    INTO parent_school_id, parent_hidden
    FROM public.community_threads AS t
    WHERE t.id = NEW.thread_id;

    IF parent_school_id IS NULL THEN
      RAISE EXCEPTION 'Thread not found.';
    END IF;
    IF parent_hidden = true AND NOT public.is_community_moderator(parent_school_id) THEN
      RAISE EXCEPTION 'Cannot support a hidden thread.';
    END IF;
    IF NOT public.can_access_community_school(parent_school_id) THEN
      RAISE EXCEPTION 'Cross-school community support is not permitted.';
    END IF;

    NEW.user_id = auth.uid();
    NEW.school_id = parent_school_id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS community_thread_supports_prepare_row ON public.community_thread_supports;
CREATE TRIGGER community_thread_supports_prepare_row
  BEFORE INSERT ON public.community_thread_supports
  FOR EACH ROW
  EXECUTE FUNCTION public.prepare_community_support_row();

CREATE OR REPLACE FUNCTION public.sync_community_support_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target_thread_id UUID;
BEGIN
  target_thread_id := COALESCE(NEW.thread_id, OLD.thread_id);
  PERFORM set_config('app.community_counter_sync', 'true', true);
  UPDATE public.community_threads
  SET support_count = (
    SELECT COUNT(*)::INTEGER
    FROM public.community_thread_supports AS s
    WHERE s.thread_id = target_thread_id
  )
  WHERE id = target_thread_id;
  PERFORM set_config('app.community_counter_sync', 'false', true);
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS community_thread_supports_sync_count ON public.community_thread_supports;
CREATE TRIGGER community_thread_supports_sync_count
  AFTER INSERT OR DELETE ON public.community_thread_supports
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_community_support_count();

CREATE OR REPLACE FUNCTION public.prepare_community_reply_row()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  parent_school_id UUID;
  parent_locked BOOLEAN;
  parent_hidden BOOLEAN;
  caller_name TEXT;
  caller_user_id TEXT;
  caller_role public.user_role;
  caller_status public.account_status;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT t.school_id, t.is_locked, t.is_hidden
    INTO parent_school_id, parent_locked, parent_hidden
    FROM public.community_threads AS t
    WHERE t.id = NEW.thread_id;

    IF parent_school_id IS NULL THEN
      RAISE EXCEPTION 'Parent thread not found.';
    END IF;
    IF parent_locked = true THEN
      RAISE EXCEPTION 'Thread is locked and cannot accept new replies.';
    END IF;

    IF auth.uid() IS NOT NULL THEN
      IF parent_hidden = true AND NOT public.is_community_moderator(parent_school_id) THEN
        RAISE EXCEPTION 'Cannot reply to a hidden thread.';
      END IF;
      IF NOT public.can_access_community_school(parent_school_id) THEN
        RAISE EXCEPTION 'Cross-school community replies are not permitted.';
      END IF;

      SELECT p.full_name, p.school_user_id, p.role, p.account_status
      INTO caller_name, caller_user_id, caller_role, caller_status
      FROM public.profiles AS p
      WHERE p.id = auth.uid();

      IF caller_status IS DISTINCT FROM 'active'::public.account_status THEN
        RAISE EXCEPTION 'Only active accounts may reply in School Community.';
      END IF;

      NEW.school_id = parent_school_id;
      NEW.author_id = auth.uid();
      NEW.author_name = COALESCE(NULLIF(trim(caller_name), ''), 'Campus Member');
      NEW.author_school_user_id = COALESCE(
        NULLIF(trim(caller_user_id), ''),
        upper(caller_role::text)
      );
      NEW.author_role = caller_role;
      NEW.is_hidden = false;
    END IF;

    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND auth.uid() IS NOT NULL THEN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.thread_id IS DISTINCT FROM OLD.thread_id
       OR NEW.school_id IS DISTINCT FROM OLD.school_id
       OR NEW.author_id IS DISTINCT FROM OLD.author_id
       OR NEW.author_name IS DISTINCT FROM OLD.author_name
       OR NEW.author_school_user_id IS DISTINCT FROM OLD.author_school_user_id
       OR NEW.author_role IS DISTINCT FROM OLD.author_role
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Reply identity fields cannot be altered.';
    END IF;

    IF NOT public.is_community_moderator(OLD.school_id) THEN
      IF OLD.author_id IS DISTINCT FROM auth.uid() THEN
        RAISE EXCEPTION 'Insufficient permissions to modify this reply.';
      END IF;
      IF OLD.is_hidden = true AND NEW.is_hidden = false THEN
        RAISE EXCEPTION 'Only faculty or school leadership may restore hidden replies.';
      END IF;
    END IF;

    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS community_replies_prepare_row ON public.community_replies;
CREATE TRIGGER community_replies_prepare_row
  BEFORE INSERT OR UPDATE ON public.community_replies
  FOR EACH ROW
  EXECUTE FUNCTION public.prepare_community_reply_row();

CREATE OR REPLACE FUNCTION public.sync_community_reply_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target_thread_id UUID;
BEGIN
  target_thread_id := COALESCE(NEW.thread_id, OLD.thread_id);
  PERFORM set_config('app.community_counter_sync', 'true', true);
  UPDATE public.community_threads
  SET reply_count = (
    SELECT COUNT(*)::INTEGER
    FROM public.community_replies AS r
    WHERE r.thread_id = target_thread_id
      AND r.is_hidden = false
  )
  WHERE id = target_thread_id;
  PERFORM set_config('app.community_counter_sync', 'false', true);
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS community_replies_sync_count ON public.community_replies;
CREATE TRIGGER community_replies_sync_count
  AFTER INSERT OR UPDATE OF is_hidden OR DELETE ON public.community_replies
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_community_reply_count();

-- ---------------------------------------------------------------------------
-- 6. Grants & Strict Multi-Tenant Row Level Security
-- ---------------------------------------------------------------------------

REVOKE ALL ON public.community_channels FROM PUBLIC, anon;
REVOKE ALL ON public.community_threads FROM PUBLIC, anon;
REVOKE ALL ON public.community_thread_supports FROM PUBLIC, anon;
REVOKE ALL ON public.community_replies FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.community_channels TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.community_threads TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.community_thread_supports TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.community_replies TO authenticated;

GRANT ALL ON public.community_channels TO service_role;
GRANT ALL ON public.community_threads TO service_role;
GRANT ALL ON public.community_thread_supports TO service_role;
GRANT ALL ON public.community_replies TO service_role;

ALTER TABLE public.community_channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_thread_supports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_replies ENABLE ROW LEVEL SECURITY;

-- community_channels policies
DROP POLICY IF EXISTS community_channels_select_scoped ON public.community_channels;
CREATE POLICY community_channels_select_scoped
  ON public.community_channels
  FOR SELECT
  TO authenticated
  USING (public.can_access_community_school(school_id));

DROP POLICY IF EXISTS community_channels_insert_moderator ON public.community_channels;
CREATE POLICY community_channels_insert_moderator
  ON public.community_channels
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_community_moderator(school_id));

DROP POLICY IF EXISTS community_channels_update_moderator ON public.community_channels;
CREATE POLICY community_channels_update_moderator
  ON public.community_channels
  FOR UPDATE
  TO authenticated
  USING (public.is_community_moderator(school_id))
  WITH CHECK (public.is_community_moderator(school_id));

DROP POLICY IF EXISTS community_channels_delete_moderator ON public.community_channels;
CREATE POLICY community_channels_delete_moderator
  ON public.community_channels
  FOR DELETE
  TO authenticated
  USING (public.is_community_moderator(school_id));

-- community_threads policies
DROP POLICY IF EXISTS community_threads_select_scoped ON public.community_threads;
CREATE POLICY community_threads_select_scoped
  ON public.community_threads
  FOR SELECT
  TO authenticated
  USING (
    public.can_access_community_school(school_id)
    AND (
      is_hidden = false
      OR public.is_community_moderator(school_id)
    )
  );

DROP POLICY IF EXISTS community_threads_insert_scoped ON public.community_threads;
CREATE POLICY community_threads_insert_scoped
  ON public.community_threads
  FOR INSERT
  TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND public.can_post_in_community_channel(channel_id, school_id)
  );

DROP POLICY IF EXISTS community_threads_update_scoped ON public.community_threads;
CREATE POLICY community_threads_update_scoped
  ON public.community_threads
  FOR UPDATE
  TO authenticated
  USING (
    public.is_community_moderator(school_id)
    OR (
      public.can_access_community_school(school_id)
      AND author_id = auth.uid()
      AND is_locked = false
    )
  )
  WITH CHECK (
    public.is_community_moderator(school_id)
    OR (
      public.can_access_community_school(school_id)
      AND author_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS community_threads_delete_scoped ON public.community_threads;
CREATE POLICY community_threads_delete_scoped
  ON public.community_threads
  FOR DELETE
  TO authenticated
  USING (
    public.is_community_moderator(school_id)
    OR (
      public.can_access_community_school(school_id)
      AND author_id = auth.uid()
    )
  );

-- community_thread_supports policies
DROP POLICY IF EXISTS community_supports_select_scoped ON public.community_thread_supports;
CREATE POLICY community_supports_select_scoped
  ON public.community_thread_supports
  FOR SELECT
  TO authenticated
  USING (public.can_access_community_school(school_id));

DROP POLICY IF EXISTS community_supports_insert_scoped ON public.community_thread_supports;
CREATE POLICY community_supports_insert_scoped
  ON public.community_thread_supports
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND public.can_access_community_school(school_id)
  );

DROP POLICY IF EXISTS community_supports_delete_own ON public.community_thread_supports;
CREATE POLICY community_supports_delete_own
  ON public.community_thread_supports
  FOR DELETE
  TO authenticated
  USING (
    user_id = auth.uid()
    AND public.can_access_community_school(school_id)
  );

-- community_replies policies
DROP POLICY IF EXISTS community_replies_select_scoped ON public.community_replies;
CREATE POLICY community_replies_select_scoped
  ON public.community_replies
  FOR SELECT
  TO authenticated
  USING (
    public.can_access_community_school(school_id)
    AND (
      is_hidden = false
      OR public.is_community_moderator(school_id)
    )
  );

DROP POLICY IF EXISTS community_replies_insert_scoped ON public.community_replies;
CREATE POLICY community_replies_insert_scoped
  ON public.community_replies
  FOR INSERT
  TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND public.can_access_community_school(school_id)
    AND EXISTS (
      SELECT 1
      FROM public.community_threads AS t
      WHERE t.id = thread_id
        AND t.school_id = school_id
        AND t.is_locked = false
        AND (t.is_hidden = false OR public.is_community_moderator(t.school_id))
    )
  );

DROP POLICY IF EXISTS community_replies_update_scoped ON public.community_replies;
CREATE POLICY community_replies_update_scoped
  ON public.community_replies
  FOR UPDATE
  TO authenticated
  USING (
    public.is_community_moderator(school_id)
    OR (
      public.can_access_community_school(school_id)
      AND author_id = auth.uid()
    )
  )
  WITH CHECK (
    public.is_community_moderator(school_id)
    OR (
      public.can_access_community_school(school_id)
      AND author_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS community_replies_delete_scoped ON public.community_replies;
CREATE POLICY community_replies_delete_scoped
  ON public.community_replies
  FOR DELETE
  TO authenticated
  USING (
    public.is_community_moderator(school_id)
    OR (
      public.can_access_community_school(school_id)
      AND author_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- 7. Enable Supabase Realtime (Filtered Safely by school_id)
-- ---------------------------------------------------------------------------

ALTER TABLE public.community_channels REPLICA IDENTITY FULL;
ALTER TABLE public.community_threads REPLICA IDENTITY FULL;
ALTER TABLE public.community_replies REPLICA IDENTITY FULL;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH tbl IN ARRAY ARRAY['community_channels', 'community_threads', 'community_replies'] LOOP
      IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = tbl
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
      END IF;
    END LOOP;
  END IF;
END $$;

COMMIT;
