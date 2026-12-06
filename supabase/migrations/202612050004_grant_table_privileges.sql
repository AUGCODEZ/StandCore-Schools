-- StandCore Schools: Explicit Table Privilege Grants for Supabase Roles
-- Migration 0004: Ensures authenticated and service_role hold baseline table privileges
-- while keeping anonymous/public access completely revoked and RLS enforced.

BEGIN;

REVOKE ALL ON public.schools FROM PUBLIC, anon;
REVOKE ALL ON public.profiles FROM PUBLIC, anon;
REVOKE ALL ON public.academic_years FROM PUBLIC, anon;
REVOKE ALL ON public.student_enrollments FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.schools TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.academic_years TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.student_enrollments TO authenticated;

GRANT ALL ON public.schools TO service_role;
GRANT ALL ON public.profiles TO service_role;
GRANT ALL ON public.academic_years TO service_role;
GRANT ALL ON public.student_enrollments TO service_role;

COMMIT;
