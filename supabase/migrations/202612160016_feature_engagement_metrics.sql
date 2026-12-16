-- StandCore Schools: Privacy-Safe Feature Engagement & Funnel Telemetry
-- Migration 0016:
--   1. Adds is_returning BOOLEAN column and engagement funnel event types to public.site_analytics_events.
--   2. Adds engagement_events column to public.site_analytics_daily_rollups for future rollup readiness.
--   3. Updates public.get_platform_insights_summary(days_back) (SECURITY DEFINER, is_platform_super_admin() gated)
--      to return aggregate engagement & conversion counts with zero PII, prompt text, or grievance content.

BEGIN;

ALTER TABLE public.site_analytics_events
  ADD COLUMN IF NOT EXISTS is_returning BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.site_analytics_events
  DROP CONSTRAINT IF EXISTS site_analytics_events_event_type_chk;

ALTER TABLE public.site_analytics_events
  ADD CONSTRAINT site_analytics_events_event_type_chk CHECK (
    event_type IN (
      'page_view',
      'session_start',
      'community_thread_created',
      'community_reply_created',
      'support_toggled',
      'relay_ai_interaction',
      'grievance_submitted',
      'signup_completed',
      'login_completed',
      'guest_demo_session'
    )
  );

CREATE INDEX IF NOT EXISTS idx_site_analytics_events_type_created
  ON public.site_analytics_events (event_type, created_at DESC);

ALTER TABLE public.site_analytics_daily_rollups
  ADD COLUMN IF NOT EXISTS engagement_events INTEGER NOT NULL DEFAULT 0;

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
  v_relay_ai_interactions INTEGER;
  v_relay_ai_views INTEGER;
  v_grievance_submissions INTEGER;
  v_successful_signups INTEGER;
  v_successful_logins INTEGER;
  v_returning_sessions INTEGER;
  v_guest_demo_sessions INTEGER;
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
    COUNT(*) FILTER (WHERE e.event_type = 'page_view')::INTEGER,
    COUNT(*) FILTER (WHERE e.event_type = 'relay_ai_interaction')::INTEGER,
    COUNT(*) FILTER (WHERE e.event_type = 'page_view' AND e.route_path = '/relay-ai')::INTEGER,
    COUNT(*) FILTER (WHERE e.event_type = 'grievance_submitted')::INTEGER,
    COUNT(*) FILTER (WHERE e.event_type = 'signup_completed')::INTEGER,
    COUNT(*) FILTER (WHERE e.event_type = 'login_completed')::INTEGER,
    COUNT(DISTINCT e.session_hash) FILTER (WHERE e.is_returning = true)::INTEGER,
    COUNT(DISTINCT e.session_hash) FILTER (WHERE e.event_type = 'guest_demo_session')::INTEGER
  INTO
    v_unique_visitor_sessions,
    v_total_page_views,
    v_relay_ai_interactions,
    v_relay_ai_views,
    v_grievance_submissions,
    v_successful_signups,
    v_successful_logins,
    v_returning_sessions,
    v_guest_demo_sessions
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
    'relay_ai_interactions', COALESCE(v_relay_ai_interactions, 0),
    'relay_ai_views', COALESCE(v_relay_ai_views, 0),
    'grievance_submissions', COALESCE(v_grievance_submissions, 0),
    'successful_signups', COALESCE(v_successful_signups, 0),
    'successful_logins', COALESCE(v_successful_logins, 0),
    'returning_sessions', COALESCE(v_returning_sessions, 0),
    'guest_demo_sessions', COALESCE(v_guest_demo_sessions, 0),
    'daily_traffic', v_daily_traffic,
    'device_breakdown', v_device_breakdown,
    'route_breakdown', v_route_breakdown
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_platform_insights_summary(INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_platform_insights_summary(INTEGER) TO authenticated;

COMMIT;
