-- StandCore Schools: Grant service_role DML on Platform Insights tables & fix POSIX hyphen regex
-- Migration 0013:
--   1. Restores explicit SELECT, INSERT, UPDATE, DELETE grants on site_analytics_events and
--      site_analytics_daily_rollups strictly to service_role (anon and authenticated remain revoked).
--   2. Fixes POSIX character-class hyphen placement in route_path CHECK constraints ('^/[a-z0-9_/-]*$').
--   3. Reloads PostgREST schema cache.

BEGIN;

GRANT SELECT, INSERT, UPDATE, DELETE
  ON TABLE public.site_analytics_events
  TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE
  ON TABLE public.site_analytics_daily_rollups
  TO service_role;

ALTER TABLE public.site_analytics_events
  DROP CONSTRAINT IF EXISTS site_analytics_events_route_path_fmt;

ALTER TABLE public.site_analytics_events
  ADD CONSTRAINT site_analytics_events_route_path_fmt CHECK (
    char_length(route_path) BETWEEN 1 AND 120
    AND route_path ~ '^/[a-z0-9_/-]*$'
  );

ALTER TABLE public.site_analytics_daily_rollups
  DROP CONSTRAINT IF EXISTS site_analytics_daily_rollups_route_fmt;

ALTER TABLE public.site_analytics_daily_rollups
  ADD CONSTRAINT site_analytics_daily_rollups_route_fmt CHECK (
    char_length(route_path) BETWEEN 1 AND 120
    AND route_path ~ '^/[a-z0-9_/-]*$'
  );

COMMIT;

NOTIFY pgrst, 'reload schema';
