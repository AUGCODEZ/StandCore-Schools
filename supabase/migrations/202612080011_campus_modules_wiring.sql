-- StandCore Schools: Complete Campus Modules Wiring
-- Migration 0011:
--   1. Announcements & Read Tracking (public.announcements, public.announcement_reads)
--   2. Polls & Surveys (public.polls, public.poll_options, public.poll_votes)
--   3. Campus Events & RSVPs (public.events, public.event_rsvps)
--   4. Counsellor Support Sessions (public.support_sessions)
--   All tables enforce strict multi-tenant school_id RLS isolation without altering grievances RLS.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Announcements & Read Tracking
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.announcements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES public.schools (id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  author_school_user_id TEXT NOT NULL,
  author_role public.user_role NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('Academic', 'Operations', 'Student Life')),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  is_pinned BOOLEAN NOT NULL DEFAULT false,
  read_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT announcements_title_length CHECK (char_length(trim(title)) BETWEEN 2 AND 160),
  CONSTRAINT announcements_body_length CHECK (char_length(trim(body)) BETWEEN 2 AND 4000),
  CONSTRAINT announcements_read_count_nonnegative CHECK (read_count >= 0)
);

CREATE TABLE IF NOT EXISTS public.announcement_reads (
  announcement_id UUID NOT NULL REFERENCES public.announcements (id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  school_id UUID NOT NULL REFERENCES public.schools (id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (announcement_id, user_id)
);

CREATE INDEX IF NOT EXISTS announcements_school_created_idx
  ON public.announcements (school_id, is_pinned DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS announcement_reads_school_idx
  ON public.announcement_reads (school_id, announcement_id);

CREATE OR REPLACE FUNCTION public.prepare_announcement_row()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  p_school UUID;
  p_name TEXT;
  p_uid TEXT;
  p_role public.user_role;
  p_status public.account_status;
BEGIN
  IF TG_OP = 'INSERT' AND auth.uid() IS NOT NULL THEN
    SELECT p.school_id, p.full_name, p.school_user_id, p.role, p.account_status
    INTO p_school, p_name, p_uid, p_role, p_status
    FROM public.profiles AS p
    WHERE p.id = auth.uid();

    IF p_status IS DISTINCT FROM 'active'::public.account_status THEN
      RAISE EXCEPTION 'Only active accounts may publish announcements.';
    END IF;

    IF p_role <> 'super_admin'::public.user_role THEN
      NEW.school_id = p_school;
    END IF;

    IF NOT public.is_community_moderator(NEW.school_id) THEN
      RAISE EXCEPTION 'Only faculty or school administrators may publish announcements.';
    END IF;

    NEW.author_id = auth.uid();
    NEW.author_name = COALESCE(NULLIF(trim(p_name), ''), 'School Staff');
    NEW.author_school_user_id = COALESCE(NULLIF(trim(p_uid), ''), upper(p_role::text));
    NEW.author_role = p_role;
    NEW.read_count = 0;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND auth.uid() IS NOT NULL THEN
    IF pg_trigger_depth() >= 2
       AND current_setting('app.announcement_counter_sync', true) = 'true' THEN
      RETURN NEW;
    END IF;
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.school_id IS DISTINCT FROM OLD.school_id
       OR NEW.author_id IS DISTINCT FROM OLD.author_id
       OR NEW.read_count IS DISTINCT FROM OLD.read_count THEN
      RAISE EXCEPTION 'Protected announcement fields cannot be modified.';
    END IF;
    NEW.updated_at = now();
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS announcements_prepare_row ON public.announcements;
CREATE TRIGGER announcements_prepare_row
  BEFORE INSERT OR UPDATE ON public.announcements
  FOR EACH ROW
  EXECUTE FUNCTION public.prepare_announcement_row();

CREATE OR REPLACE FUNCTION public.prepare_announcement_read_row()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  parent_school UUID;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    SELECT a.school_id INTO parent_school FROM public.announcements AS a WHERE a.id = NEW.announcement_id;
    IF parent_school IS NULL THEN
      RAISE EXCEPTION 'Announcement not found.';
    END IF;
    NEW.user_id = auth.uid();
    NEW.school_id = parent_school;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS announcement_reads_prepare_row ON public.announcement_reads;
CREATE TRIGGER announcement_reads_prepare_row
  BEFORE INSERT ON public.announcement_reads
  FOR EACH ROW
  EXECUTE FUNCTION public.prepare_announcement_read_row();

CREATE OR REPLACE FUNCTION public.sync_announcement_read_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target_id UUID;
BEGIN
  target_id := COALESCE(NEW.announcement_id, OLD.announcement_id);
  PERFORM set_config('app.announcement_counter_sync', 'true', true);
  UPDATE public.announcements
  SET read_count = (
    SELECT COUNT(*)::INTEGER
    FROM public.announcement_reads AS r
    WHERE r.announcement_id = target_id
  )
  WHERE id = target_id;
  PERFORM set_config('app.announcement_counter_sync', 'false', true);
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS announcement_reads_sync_count ON public.announcement_reads;
CREATE TRIGGER announcement_reads_sync_count
  AFTER INSERT OR DELETE ON public.announcement_reads
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_announcement_read_count();

-- ---------------------------------------------------------------------------
-- 2. Polls & Surveys
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.polls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES public.schools (id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  author_role public.user_role NOT NULL,
  question TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
  closes_at TIMESTAMPTZ,
  total_votes INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT polls_question_length CHECK (char_length(trim(question)) BETWEEN 3 AND 240),
  CONSTRAINT polls_total_votes_nonnegative CHECK (total_votes >= 0)
);

CREATE TABLE IF NOT EXISTS public.poll_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id UUID NOT NULL REFERENCES public.polls (id) ON DELETE CASCADE,
  school_id UUID NOT NULL REFERENCES public.schools (id) ON DELETE CASCADE,
  option_text TEXT NOT NULL,
  position_index INTEGER NOT NULL DEFAULT 0,
  vote_count INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT poll_options_text_length CHECK (char_length(trim(option_text)) BETWEEN 1 AND 120),
  CONSTRAINT poll_options_vote_count_nonnegative CHECK (vote_count >= 0)
);

CREATE TABLE IF NOT EXISTS public.poll_votes (
  poll_id UUID NOT NULL REFERENCES public.polls (id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  option_id UUID NOT NULL REFERENCES public.poll_options (id) ON DELETE CASCADE,
  school_id UUID NOT NULL REFERENCES public.schools (id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (poll_id, user_id)
);

CREATE INDEX IF NOT EXISTS polls_school_status_idx
  ON public.polls (school_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS poll_options_poll_idx
  ON public.poll_options (poll_id, position_index ASC);

CREATE INDEX IF NOT EXISTS poll_votes_school_idx
  ON public.poll_votes (school_id, poll_id);

CREATE OR REPLACE FUNCTION public.prepare_poll_row()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  p_school UUID;
  p_name TEXT;
  p_role public.user_role;
BEGIN
  IF TG_OP = 'INSERT' AND auth.uid() IS NOT NULL THEN
    SELECT p.school_id, p.full_name, p.role
    INTO p_school, p_name, p_role
    FROM public.profiles AS p
    WHERE p.id = auth.uid();

    IF p_role <> 'super_admin'::public.user_role THEN
      NEW.school_id = p_school;
    END IF;
    IF NOT public.is_community_moderator(NEW.school_id) THEN
      RAISE EXCEPTION 'Only faculty or school administrators may create polls.';
    END IF;

    NEW.author_id = auth.uid();
    NEW.author_name = COALESCE(NULLIF(trim(p_name), ''), 'School Staff');
    NEW.author_role = p_role;
    NEW.total_votes = 0;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND auth.uid() IS NOT NULL THEN
    IF pg_trigger_depth() >= 2
       AND current_setting('app.poll_counter_sync', true) = 'true' THEN
      RETURN NEW;
    END IF;
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.school_id IS DISTINCT FROM OLD.school_id
       OR NEW.author_id IS DISTINCT FROM OLD.author_id
       OR NEW.total_votes IS DISTINCT FROM OLD.total_votes THEN
      RAISE EXCEPTION 'Poll identity and total_votes cannot be altered directly.';
    END IF;
    NEW.updated_at = now();
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS polls_prepare_row ON public.polls;
CREATE TRIGGER polls_prepare_row
  BEFORE INSERT OR UPDATE ON public.polls
  FOR EACH ROW
  EXECUTE FUNCTION public.prepare_poll_row();

CREATE OR REPLACE FUNCTION public.prepare_poll_option_row()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  parent_school UUID;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT p.school_id INTO parent_school FROM public.polls AS p WHERE p.id = NEW.poll_id;
    IF parent_school IS NULL THEN
      RAISE EXCEPTION 'Parent poll not found.';
    END IF;
    NEW.school_id = parent_school;
    NEW.vote_count = 0;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND auth.uid() IS NOT NULL THEN
    IF pg_trigger_depth() >= 2
       AND current_setting('app.poll_counter_sync', true) = 'true' THEN
      RETURN NEW;
    END IF;
    IF NEW.vote_count IS DISTINCT FROM OLD.vote_count THEN
      RAISE EXCEPTION 'Option vote_count cannot be updated directly.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS poll_options_prepare_row ON public.poll_options;
CREATE TRIGGER poll_options_prepare_row
  BEFORE INSERT OR UPDATE ON public.poll_options
  FOR EACH ROW
  EXECUTE FUNCTION public.prepare_poll_option_row();

CREATE OR REPLACE FUNCTION public.prepare_poll_vote_row()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  p_rec RECORD;
  opt_poll UUID;
BEGIN
  SELECT p.school_id, p.status, p.closes_at INTO p_rec FROM public.polls AS p WHERE p.id = NEW.poll_id;
  SELECT o.poll_id INTO opt_poll FROM public.poll_options AS o WHERE o.id = NEW.option_id;

  IF p_rec.school_id IS NULL OR opt_poll IS DISTINCT FROM NEW.poll_id THEN
    RAISE EXCEPTION 'Invalid poll option.';
  END IF;
  IF p_rec.status = 'closed' OR (p_rec.closes_at IS NOT NULL AND p_rec.closes_at < now()) THEN
    RAISE EXCEPTION 'This poll is closed and no longer accepts votes.';
  END IF;

  IF auth.uid() IS NOT NULL THEN
    NEW.user_id = auth.uid();
    NEW.school_id = p_rec.school_id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS poll_votes_prepare_row ON public.poll_votes;
CREATE TRIGGER poll_votes_prepare_row
  BEFORE INSERT OR UPDATE ON public.poll_votes
  FOR EACH ROW
  EXECUTE FUNCTION public.prepare_poll_vote_row();

CREATE OR REPLACE FUNCTION public.sync_poll_vote_counts()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target_poll UUID;
BEGIN
  target_poll := COALESCE(NEW.poll_id, OLD.poll_id);
  PERFORM set_config('app.poll_counter_sync', 'true', true);

  UPDATE public.poll_options AS o
  SET vote_count = (
    SELECT COUNT(*)::INTEGER
    FROM public.poll_votes AS v
    WHERE v.option_id = o.id
  )
  WHERE o.poll_id = target_poll;

  UPDATE public.polls
  SET total_votes = (
    SELECT COUNT(*)::INTEGER
    FROM public.poll_votes AS v
    WHERE v.poll_id = target_poll
  )
  WHERE id = target_poll;

  PERFORM set_config('app.poll_counter_sync', 'false', true);
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS poll_votes_sync_counts ON public.poll_votes;
CREATE TRIGGER poll_votes_sync_counts
  AFTER INSERT OR UPDATE OR DELETE ON public.poll_votes
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_poll_vote_counts();

-- ---------------------------------------------------------------------------
-- 3. Events & RSVPs
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES public.schools (id) ON DELETE CASCADE,
  academic_year_id UUID REFERENCES public.academic_years (id) ON DELETE SET NULL,
  author_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  location TEXT NOT NULL DEFAULT '',
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ,
  rsvp_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT events_title_length CHECK (char_length(trim(title)) BETWEEN 2 AND 160),
  CONSTRAINT events_rsvp_nonnegative CHECK (rsvp_count >= 0)
);

CREATE TABLE IF NOT EXISTS public.event_rsvps (
  event_id UUID NOT NULL REFERENCES public.events (id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  school_id UUID NOT NULL REFERENCES public.schools (id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, user_id)
);

CREATE INDEX IF NOT EXISTS events_school_starts_idx
  ON public.events (school_id, starts_at ASC);

CREATE INDEX IF NOT EXISTS event_rsvps_school_idx
  ON public.event_rsvps (school_id, event_id);

CREATE OR REPLACE FUNCTION public.prepare_event_row()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  p_school UUID;
  p_name TEXT;
  p_role public.user_role;
BEGIN
  IF TG_OP = 'INSERT' AND auth.uid() IS NOT NULL THEN
    SELECT p.school_id, p.full_name, p.role INTO p_school, p_name, p_role
    FROM public.profiles AS p WHERE p.id = auth.uid();

    IF p_role <> 'super_admin'::public.user_role THEN
      NEW.school_id = p_school;
    END IF;
    IF NOT public.is_community_moderator(NEW.school_id) THEN
      RAISE EXCEPTION 'Only faculty or school administrators may schedule events.';
    END IF;

    NEW.author_id = auth.uid();
    NEW.author_name = COALESCE(NULLIF(trim(p_name), ''), 'School Staff');
    NEW.rsvp_count = 0;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND auth.uid() IS NOT NULL THEN
    IF pg_trigger_depth() >= 2
       AND current_setting('app.event_counter_sync', true) = 'true' THEN
      RETURN NEW;
    END IF;
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.school_id IS DISTINCT FROM OLD.school_id
       OR NEW.author_id IS DISTINCT FROM OLD.author_id
       OR NEW.rsvp_count IS DISTINCT FROM OLD.rsvp_count THEN
      RAISE EXCEPTION 'Event identity and rsvp_count cannot be altered directly.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS events_prepare_row ON public.events;
CREATE TRIGGER events_prepare_row
  BEFORE INSERT OR UPDATE ON public.events
  FOR EACH ROW
  EXECUTE FUNCTION public.prepare_event_row();

CREATE OR REPLACE FUNCTION public.prepare_event_rsvp_row()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  parent_school UUID;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    SELECT e.school_id INTO parent_school FROM public.events AS e WHERE e.id = NEW.event_id;
    IF parent_school IS NULL THEN
      RAISE EXCEPTION 'Event not found.';
    END IF;
    NEW.user_id = auth.uid();
    NEW.school_id = parent_school;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS event_rsvps_prepare_row ON public.event_rsvps;
CREATE TRIGGER event_rsvps_prepare_row
  BEFORE INSERT ON public.event_rsvps
  FOR EACH ROW
  EXECUTE FUNCTION public.prepare_event_rsvp_row();

CREATE OR REPLACE FUNCTION public.sync_event_rsvp_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target_event UUID;
BEGIN
  target_event := COALESCE(NEW.event_id, OLD.event_id);
  PERFORM set_config('app.event_counter_sync', 'true', true);
  UPDATE public.events
  SET rsvp_count = (
    SELECT COUNT(*)::INTEGER
    FROM public.event_rsvps AS r
    WHERE r.event_id = target_event
  )
  WHERE id = target_event;
  PERFORM set_config('app.event_counter_sync', 'false', true);
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS event_rsvps_sync_count ON public.event_rsvps;
CREATE TRIGGER event_rsvps_sync_count
  AFTER INSERT OR DELETE ON public.event_rsvps
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_event_rsvp_count();

-- ---------------------------------------------------------------------------
-- 4. Counsellor Support Sessions
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.support_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES public.schools (id) ON DELETE CASCADE,
  counsellor_id UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  counsellor_name TEXT NOT NULL DEFAULT '',
  student_label TEXT NOT NULL DEFAULT '',
  topic TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  scheduled_for TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'completed', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT support_sessions_topic_length CHECK (char_length(trim(topic)) BETWEEN 2 AND 200)
);

CREATE INDEX IF NOT EXISTS support_sessions_school_idx
  ON public.support_sessions (school_id, scheduled_for ASC);

CREATE OR REPLACE FUNCTION public.prepare_support_session_row()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  p_school UUID;
  p_name TEXT;
  p_role public.user_role;
BEGIN
  IF TG_OP = 'INSERT' AND auth.uid() IS NOT NULL THEN
    SELECT p.school_id, p.full_name, p.role INTO p_school, p_name, p_role
    FROM public.profiles AS p WHERE p.id = auth.uid();

    IF p_role NOT IN ('counsellor'::public.user_role, 'principal'::public.user_role, 'super_admin'::public.user_role) THEN
      RAISE EXCEPTION 'Only authorised student support staff may schedule sessions.';
    END IF;

    IF p_role <> 'super_admin'::public.user_role THEN
      NEW.school_id = p_school;
    END IF;
    NEW.counsellor_id = auth.uid();
    NEW.counsellor_name = COALESCE(NULLIF(trim(p_name), ''), 'Support Counsellor');
  END IF;

  IF TG_OP = 'UPDATE' AND auth.uid() IS NOT NULL THEN
    NEW.updated_at = now();
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS support_sessions_prepare_row ON public.support_sessions;
CREATE TRIGGER support_sessions_prepare_row
  BEFORE INSERT OR UPDATE ON public.support_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.prepare_support_session_row();

-- ---------------------------------------------------------------------------
-- 5. Grants & Strict Multi-Tenant Row Level Security
-- ---------------------------------------------------------------------------

REVOKE ALL ON public.announcements FROM PUBLIC, anon;
REVOKE ALL ON public.announcement_reads FROM PUBLIC, anon;
REVOKE ALL ON public.polls FROM PUBLIC, anon;
REVOKE ALL ON public.poll_options FROM PUBLIC, anon;
REVOKE ALL ON public.poll_votes FROM PUBLIC, anon;
REVOKE ALL ON public.events FROM PUBLIC, anon;
REVOKE ALL ON public.event_rsvps FROM PUBLIC, anon;
REVOKE ALL ON public.support_sessions FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.announcements TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.announcement_reads TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.polls TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.poll_options TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.poll_votes TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.events TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.event_rsvps TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.support_sessions TO authenticated;

GRANT ALL ON public.announcements TO service_role;
GRANT ALL ON public.announcement_reads TO service_role;
GRANT ALL ON public.polls TO service_role;
GRANT ALL ON public.poll_options TO service_role;
GRANT ALL ON public.poll_votes TO service_role;
GRANT ALL ON public.events TO service_role;
GRANT ALL ON public.event_rsvps TO service_role;
GRANT ALL ON public.support_sessions TO service_role;

ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcement_reads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.polls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poll_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poll_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_rsvps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_sessions ENABLE ROW LEVEL SECURITY;

-- Announcements RLS
DROP POLICY IF EXISTS announcements_select_scoped ON public.announcements;
CREATE POLICY announcements_select_scoped ON public.announcements FOR SELECT TO authenticated
  USING (public.can_access_community_school(school_id));
DROP POLICY IF EXISTS announcements_insert_staff ON public.announcements;
CREATE POLICY announcements_insert_staff ON public.announcements FOR INSERT TO authenticated
  WITH CHECK (public.is_community_moderator(school_id));
DROP POLICY IF EXISTS announcements_update_staff ON public.announcements;
CREATE POLICY announcements_update_staff ON public.announcements FOR UPDATE TO authenticated
  USING (public.is_community_moderator(school_id))
  WITH CHECK (public.is_community_moderator(school_id));
DROP POLICY IF EXISTS announcements_delete_staff ON public.announcements;
CREATE POLICY announcements_delete_staff ON public.announcements FOR DELETE TO authenticated
  USING (public.is_community_moderator(school_id));

DROP POLICY IF EXISTS announcement_reads_select_scoped ON public.announcement_reads;
CREATE POLICY announcement_reads_select_scoped ON public.announcement_reads FOR SELECT TO authenticated
  USING (public.can_access_community_school(school_id));
DROP POLICY IF EXISTS announcement_reads_insert_own ON public.announcement_reads;
CREATE POLICY announcement_reads_insert_own ON public.announcement_reads FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.can_access_community_school(school_id));
DROP POLICY IF EXISTS announcement_reads_delete_own ON public.announcement_reads;
CREATE POLICY announcement_reads_delete_own ON public.announcement_reads FOR DELETE TO authenticated
  USING (user_id = auth.uid() AND public.can_access_community_school(school_id));

-- Polls RLS
DROP POLICY IF EXISTS polls_select_scoped ON public.polls;
CREATE POLICY polls_select_scoped ON public.polls FOR SELECT TO authenticated
  USING (public.can_access_community_school(school_id));
DROP POLICY IF EXISTS polls_insert_staff ON public.polls;
CREATE POLICY polls_insert_staff ON public.polls FOR INSERT TO authenticated
  WITH CHECK (public.is_community_moderator(school_id));
DROP POLICY IF EXISTS polls_update_staff ON public.polls;
CREATE POLICY polls_update_staff ON public.polls FOR UPDATE TO authenticated
  USING (public.is_community_moderator(school_id))
  WITH CHECK (public.is_community_moderator(school_id));
DROP POLICY IF EXISTS polls_delete_staff ON public.polls;
CREATE POLICY polls_delete_staff ON public.polls FOR DELETE TO authenticated
  USING (public.is_community_moderator(school_id));

DROP POLICY IF EXISTS poll_options_select_scoped ON public.poll_options;
CREATE POLICY poll_options_select_scoped ON public.poll_options FOR SELECT TO authenticated
  USING (public.can_access_community_school(school_id));
DROP POLICY IF EXISTS poll_options_insert_staff ON public.poll_options;
CREATE POLICY poll_options_insert_staff ON public.poll_options FOR INSERT TO authenticated
  WITH CHECK (public.is_community_moderator(school_id));
DROP POLICY IF EXISTS poll_options_delete_staff ON public.poll_options;
CREATE POLICY poll_options_delete_staff ON public.poll_options FOR DELETE TO authenticated
  USING (public.is_community_moderator(school_id));

DROP POLICY IF EXISTS poll_votes_select_scoped ON public.poll_votes;
CREATE POLICY poll_votes_select_scoped ON public.poll_votes FOR SELECT TO authenticated
  USING (public.can_access_community_school(school_id));
DROP POLICY IF EXISTS poll_votes_insert_own ON public.poll_votes;
CREATE POLICY poll_votes_insert_own ON public.poll_votes FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.can_access_community_school(school_id));
DROP POLICY IF EXISTS poll_votes_update_own ON public.poll_votes;
CREATE POLICY poll_votes_update_own ON public.poll_votes FOR UPDATE TO authenticated
  USING (user_id = auth.uid() AND public.can_access_community_school(school_id))
  WITH CHECK (user_id = auth.uid() AND public.can_access_community_school(school_id));
DROP POLICY IF EXISTS poll_votes_delete_own ON public.poll_votes;
CREATE POLICY poll_votes_delete_own ON public.poll_votes FOR DELETE TO authenticated
  USING (user_id = auth.uid() AND public.can_access_community_school(school_id));

-- Events RLS
DROP POLICY IF EXISTS events_select_scoped ON public.events;
CREATE POLICY events_select_scoped ON public.events FOR SELECT TO authenticated
  USING (public.can_access_community_school(school_id));
DROP POLICY IF EXISTS events_insert_staff ON public.events;
CREATE POLICY events_insert_staff ON public.events FOR INSERT TO authenticated
  WITH CHECK (public.is_community_moderator(school_id));
DROP POLICY IF EXISTS events_update_staff ON public.events;
CREATE POLICY events_update_staff ON public.events FOR UPDATE TO authenticated
  USING (public.is_community_moderator(school_id))
  WITH CHECK (public.is_community_moderator(school_id));
DROP POLICY IF EXISTS events_delete_staff ON public.events;
CREATE POLICY events_delete_staff ON public.events FOR DELETE TO authenticated
  USING (public.is_community_moderator(school_id));

DROP POLICY IF EXISTS event_rsvps_select_scoped ON public.event_rsvps;
CREATE POLICY event_rsvps_select_scoped ON public.event_rsvps FOR SELECT TO authenticated
  USING (public.can_access_community_school(school_id));
DROP POLICY IF EXISTS event_rsvps_insert_own ON public.event_rsvps;
CREATE POLICY event_rsvps_insert_own ON public.event_rsvps FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.can_access_community_school(school_id));
DROP POLICY IF EXISTS event_rsvps_delete_own ON public.event_rsvps;
CREATE POLICY event_rsvps_delete_own ON public.event_rsvps FOR DELETE TO authenticated
  USING (user_id = auth.uid() AND public.can_access_community_school(school_id));

-- Support Sessions RLS (restricted to school counsellors & principals in that school)
DROP POLICY IF EXISTS support_sessions_select_staff ON public.support_sessions;
CREATE POLICY support_sessions_select_staff ON public.support_sessions FOR SELECT TO authenticated
  USING (
    public.current_user_is_active()
    AND school_id = public.current_user_school_id()
    AND public.current_user_role() IN ('counsellor'::public.user_role, 'principal'::public.user_role)
  );
DROP POLICY IF EXISTS support_sessions_insert_staff ON public.support_sessions;
CREATE POLICY support_sessions_insert_staff ON public.support_sessions FOR INSERT TO authenticated
  WITH CHECK (
    counsellor_id = auth.uid()
    AND public.current_user_is_active()
    AND school_id = public.current_user_school_id()
    AND public.current_user_role() IN ('counsellor'::public.user_role, 'principal'::public.user_role)
  );
DROP POLICY IF EXISTS support_sessions_update_staff ON public.support_sessions;
CREATE POLICY support_sessions_update_staff ON public.support_sessions FOR UPDATE TO authenticated
  USING (
    public.current_user_is_active()
    AND school_id = public.current_user_school_id()
    AND public.current_user_role() IN ('counsellor'::public.user_role, 'principal'::public.user_role)
  )
  WITH CHECK (
    public.current_user_is_active()
    AND school_id = public.current_user_school_id()
    AND public.current_user_role() IN ('counsellor'::public.user_role, 'principal'::public.user_role)
  );
DROP POLICY IF EXISTS support_sessions_delete_staff ON public.support_sessions;
CREATE POLICY support_sessions_delete_staff ON public.support_sessions FOR DELETE TO authenticated
  USING (
    public.current_user_is_active()
    AND school_id = public.current_user_school_id()
    AND public.current_user_role() IN ('counsellor'::public.user_role, 'principal'::public.user_role)
  );

COMMIT;
