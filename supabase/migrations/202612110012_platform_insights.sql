-- StandCore Schools: Platform Insights Telemetry Schema & Super Admin Analytics RPCs
-- Migration 0012:
--   1. Creates public.site_analytics_events and public.site_analytics_daily_rollups.
--   2. Locks down direct access via RLS + REVOKE ALL FROM PUBLIC, anon, authenticated.
--   3. Adds SECURITY DEFINER RPCs get_platform_insights_summary(days_back) and
--      get_platform_school_activity(days_back), strictly gated to public.is_platform_super_admin().
--   4. Zero alterations to public.grievances or public.grievance_history policies.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Analytics Event & Rollup Tables
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.site_analytics_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_hash TEXT NOT NULL,
  school_id UUID NULL REFERENCES public.schools (id) ON DELETE SET NULL,
  user_role TEXT NULL,
  route_path TEXT NOT NULL,
  event_type TEXT NOT NULL,
  device_type TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT site_analytics_events_session_hash_len CHECK (char_length(session_hash) BETWEEN 32 AND 128),
  CONSTRAINT site_analytics_events_user_role_len CHECK (user_role IS NULL OR char_length(user_role) <= 40),
  CONSTRAINT site_analytics_events_route_path_fmt CHECK (
    char_length(route_path) BETWEEN 1 AND 120
    AND route_path ~ '^/[a-z0-9\-_/]*$'
  ),
  CONSTRAINT site_analytics_events_event_type_chk CHECK (
    event_type IN (
      'page_view',
      'session_start',
      'community_thread_created',
      'community_reply_created',
      'support_toggled'
    )
  ),
  CONSTRAINT site_analytics_events_device_type_chk CHECK (
    device_type IN ('desktop', 'mobile', 'tablet')
  )
);

CREATE TABLE IF NOT EXISTS public.site_analytics_daily_rollups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rollup_date DATE NOT NULL,
  school_id UUID NULL REFERENCES public.schools (id) ON DELETE SET NULL,
  device_type TEXT NOT NULL,
  route_path TEXT NOT NULL,
  unique_sessions INTEGER NOT NULL DEFAULT 0,
  page_views INTEGER NOT NULL DEFAULT 0,
  community_events INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT site_analytics_daily_rollups_device_chk CHECK (
    device_type IN ('desktop', 'mobile', 'tablet')
  ),
  CONSTRAINT site_analytics_daily_rollups_route_fmt CHECK (
    char_length(route_path) BETWEEN 1 AND 120
    AND route_path ~ '^/[a-z0-9\-_/]*$'
  ),
  CONSTRAINT site_analytics_daily_rollups_counts_chk CHECK (
    unique_sessions >= 0
    AND page_views >= 0
    AND community_events >= 0
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_site_analytics_daily_rollups_unique
  ON public.site_analytics_daily_rollups (
    rollup_date,
    COALESCE(school_id, '00000000-0000-0000-0000-000000000000'::uuid),
    device_type,
    route_path
  );

CREATE INDEX IF NOT EXISTS idx_site_analytics_events_created_at
  ON public.site_analytics_events (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_site_analytics_events_school_created
  ON public.site_analytics_events (school_id, created_at DESC)
  WHERE school_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_site_analytics_events_route_created
  ON public.site_analytics_events (route_path, created_at DESC);

-- ---------------------------------------------------------------------------
-- 2. Strict Table Lockdown (Service-Role Writes Only; Zero Direct Client Access)
-- ---------------------------------------------------------------------------

ALTER TABLE public.site_analytics_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_analytics_daily_rollups ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.site_analytics_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.site_analytics_daily_rollups FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Super-Admin-Only Platform Insights Summary RPC
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_platform_insights_summary(days_back INTEGER DEFAULT 7)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_cutoff TIMESTAMPTZ;
  v_start_date DATE;
  v_end_date DATE;
  v_unique_visitor_sessions INTEGER;
  v_total_page_views INTEGER;
  v_onboarded_schools INTEGER;
  v_active_schools INTEGER;
  v_community_threads INTEGER;
  v_community_replies INTEGER;
  v_daily_traffic JSONB;
  v_device_breakdown JSONB;
  v_route_breakdown JSONB;
BEGIN
  IF NOT public.is_platform_super_admin() THEN
    RAISE EXCEPTION 'Access denied' USING ERRCODE = '42501';
  END IF;

  IF days_back IS NULL OR days_back NOT IN (1, 7, 30) THEN
    RAISE EXCEPTION 'days_back must be 1, 7, or 30.' USING ERRCODE = '22023';
  END IF;

  v_cutoff := now() - make_interval(days => days_back);
  v_end_date := (now() AT TIME ZONE 'UTC')::DATE;
  v_start_date := v_end_date - (days_back - 1);

  SELECT
    COUNT(DISTINCT e.session_hash)::INTEGER,
    COUNT(*) FILTER (WHERE e.event_type = 'page_view')::INTEGER
  INTO v_unique_visitor_sessions, v_total_page_views
  FROM public.site_analytics_events AS e
  WHERE e.created_at >= v_cutoff;

  SELECT COUNT(*)::INTEGER
  INTO v_onboarded_schools
  FROM public.schools AS s
  WHERE s.status IN ('pilot'::public.school_status, 'active'::public.school_status);

  SELECT COUNT(DISTINCT active_rows.school_id)::INTEGER
  INTO v_active_schools
  FROM (
    SELECT e.school_id
    FROM public.site_analytics_events AS e
    INNER JOIN public.schools AS s ON s.id = e.school_id
    WHERE e.school_id IS NOT NULL
      AND s.status IN ('pilot'::public.school_status, 'active'::public.school_status)
      AND e.created_at >= v_cutoff
    UNION
    SELECT t.school_id
    FROM public.community_threads AS t
    INNER JOIN public.schools AS s ON s.id = t.school_id
    WHERE t.is_hidden = false
      AND s.status IN ('pilot'::public.school_status, 'active'::public.school_status)
      AND t.created_at >= v_cutoff
    UNION
    SELECT r.school_id
    FROM public.community_replies AS r
    INNER JOIN public.schools AS s ON s.id = r.school_id
    WHERE r.is_hidden = false
      AND s.status IN ('pilot'::public.school_status, 'active'::public.school_status)
      AND r.created_at >= v_cutoff
  ) AS active_rows;

  SELECT COUNT(*)::INTEGER
  INTO v_community_threads
  FROM public.community_threads AS t
  WHERE t.is_hidden = false
    AND t.created_at >= v_cutoff;

  SELECT COUNT(*)::INTEGER
  INTO v_community_replies
  FROM public.community_replies AS r
  WHERE r.is_hidden = false
    AND r.created_at >= v_cutoff;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'date', to_char(gs.day, 'YYYY-MM-DD'),
        'visitor_sessions', COALESCE(ev.visitor_sessions, 0),
        'page_views', COALESCE(ev.page_views, 0)
      )
      ORDER BY gs.day ASC
    ),
    '[]'::jsonb
  )
  INTO v_daily_traffic
  FROM generate_series(v_start_date, v_end_date, INTERVAL '1 day') AS gs(day)
  LEFT JOIN (
    SELECT
      (e.created_at AT TIME ZONE 'UTC')::DATE AS event_day,
      COUNT(DISTINCT e.session_hash)::INTEGER AS visitor_sessions,
      COUNT(*) FILTER (WHERE e.event_type = 'page_view')::INTEGER AS page_views
    FROM public.site_analytics_events AS e
    WHERE e.created_at >= v_cutoff
    GROUP BY (e.created_at AT TIME ZONE 'UTC')::DATE
  ) AS ev
    ON ev.event_day = gs.day::DATE;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'device_type', dev.device_type,
        'sessions', COALESCE(counts.sessions, 0)
      )
      ORDER BY dev.sort_order ASC
    ),
    '[]'::jsonb
  )
  INTO v_device_breakdown
  FROM (
    VALUES ('desktop', 1), ('mobile', 2), ('tablet', 3)
  ) AS dev(device_type, sort_order)
  LEFT JOIN (
    SELECT
      e.device_type,
      COUNT(DISTINCT e.session_hash)::INTEGER AS sessions
    FROM public.site_analytics_events AS e
    WHERE e.created_at >= v_cutoff
    GROUP BY e.device_type
  ) AS counts
    ON counts.device_type = dev.device_type;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'route_path', top_routes.route_path,
        'views', top_routes.views
      )
      ORDER BY top_routes.views DESC, top_routes.route_path ASC
    ),
    '[]'::jsonb
  )
  INTO v_route_breakdown
  FROM (
    SELECT
      e.route_path,
      COUNT(*)::INTEGER AS views
    FROM public.site_analytics_events AS e
    WHERE e.event_type = 'page_view'
      AND e.created_at >= v_cutoff
    GROUP BY e.route_path
    ORDER BY views DESC, e.route_path ASC
    LIMIT 10
  ) AS top_routes;

  RETURN jsonb_build_object(
    'days_back', days_back,
    'unique_visitor_sessions', COALESCE(v_unique_visitor_sessions, 0),
    'total_page_views', COALESCE(v_total_page_views, 0),
    'onboarded_schools', COALESCE(v_onboarded_schools, 0),
    'active_schools', COALESCE(v_active_schools, 0),
    'community_activity', COALESCE(v_community_threads, 0) + COALESCE(v_community_replies, 0),
    'daily_traffic', v_daily_traffic,
    'device_breakdown', v_device_breakdown,
    'route_breakdown', v_route_breakdown
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_platform_insights_summary(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_platform_insights_summary(INTEGER) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. Super-Admin-Only Per-School Activity & Anonymized Recent Activity RPC
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_platform_school_activity(days_back INTEGER DEFAULT 7)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_cutoff TIMESTAMPTZ;
  v_schools JSONB;
  v_recent_events JSONB;
BEGIN
  IF NOT public.is_platform_super_admin() THEN
    RAISE EXCEPTION 'Access denied' USING ERRCODE = '42501';
  END IF;

  IF days_back IS NULL OR days_back NOT IN (1, 7, 30) THEN
    RAISE EXCEPTION 'days_back must be 1, 7, or 30.' USING ERRCODE = '22023';
  END IF;

  v_cutoff := now() - make_interval(days => days_back);

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'school_id', s.id,
        'school_code', s.school_code,
        'school_name', s.name,
        'status', s.status,
        'active_sessions', COALESCE(ev.active_sessions, 0),
        'threads_count', COALESCE(th.threads_count, 0),
        'replies_count', COALESCE(rp.replies_count, 0),
        'last_active_at', NULLIF(
          GREATEST(
            COALESCE(ev.last_event_at, '-infinity'::TIMESTAMPTZ),
            COALESCE(th.last_thread_at, '-infinity'::TIMESTAMPTZ),
            COALESCE(rp.last_reply_at, '-infinity'::TIMESTAMPTZ)
          ),
          '-infinity'::TIMESTAMPTZ
        )
      )
      ORDER BY
        COALESCE(ev.active_sessions, 0) DESC,
        COALESCE(th.threads_count, 0) DESC,
        s.name ASC
    ),
    '[]'::jsonb
  )
  INTO v_schools
  FROM public.schools AS s
  LEFT JOIN LATERAL (
    SELECT
      COUNT(DISTINCT e.session_hash)::INTEGER AS active_sessions,
      MAX(e.created_at) AS last_event_at
    FROM public.site_analytics_events AS e
    WHERE e.school_id = s.id
      AND e.created_at >= v_cutoff
  ) AS ev ON true
  LEFT JOIN LATERAL (
    SELECT
      COUNT(*)::INTEGER AS threads_count,
      MAX(t.created_at) AS last_thread_at
    FROM public.community_threads AS t
    WHERE t.school_id = s.id
      AND t.is_hidden = false
      AND t.created_at >= v_cutoff
  ) AS th ON true
  LEFT JOIN LATERAL (
    SELECT
      COUNT(*)::INTEGER AS replies_count,
      MAX(r.created_at) AS last_reply_at
    FROM public.community_replies AS r
    WHERE r.school_id = s.id
      AND r.is_hidden = false
      AND r.created_at >= v_cutoff
  ) AS rp ON true
  WHERE s.status IN ('pilot'::public.school_status, 'active'::public.school_status);

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', recent.id,
        'school_code', recent.school_code,
        'school_name', recent.school_name,
        'route_path', recent.route_path,
        'event_type', recent.event_type,
        'device_type', recent.device_type,
        'created_at', recent.created_at
      )
      ORDER BY recent.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_recent_events
  FROM (
    SELECT
      e.id,
      s.school_code,
      COALESCE(s.name, 'Public Visitor') AS school_name,
      e.route_path,
      e.event_type,
      e.device_type,
      e.created_at
    FROM public.site_analytics_events AS e
    LEFT JOIN public.schools AS s
      ON s.id = e.school_id
    WHERE e.created_at >= v_cutoff
    ORDER BY e.created_at DESC
    LIMIT 15
  ) AS recent;

  RETURN jsonb_build_object(
    'days_back', days_back,
    'schools', v_schools,
    'recent_events', v_recent_events
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_platform_school_activity(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_platform_school_activity(INTEGER) TO authenticated;

COMMIT;
