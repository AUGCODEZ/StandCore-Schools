-- StandCore Schools: Initial Multi-School Database Schema
-- Migration 0001: Enums, core tables, relational integrity constraints, indexes, and lifecycle triggers.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Domain Enums
-- ---------------------------------------------------------------------------

CREATE TYPE public.user_role AS ENUM (
  'student',
  'teacher',
  'administrator',
  'principal',
  'counsellor',
  'super_admin'
);

CREATE TYPE public.account_status AS ENUM (
  'pending',
  'active',
  'suspended',
  'inactive'
);

CREATE TYPE public.enrollment_status AS ENUM (
  'active',
  'promoted',
  'transferred',
  'withdrawn',
  'graduated'
);

-- ---------------------------------------------------------------------------
-- 2. Core Tables
-- ---------------------------------------------------------------------------

CREATE TABLE public.schools (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  school_code TEXT NOT NULL,
  logo_url TEXT,
  preferred_language TEXT NOT NULL DEFAULT 'en',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT schools_name_not_blank CHECK (char_length(trim(name)) > 0),
  CONSTRAINT schools_code_format CHECK (school_code ~ '^[A-Za-z0-9_-]{2,32}$'),
  CONSTRAINT schools_code_unique UNIQUE (school_code),
  CONSTRAINT schools_preferred_language_not_blank CHECK (char_length(trim(preferred_language)) > 0)
);

CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  school_id UUID REFERENCES public.schools (id) ON DELETE RESTRICT,
  full_name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  role public.user_role NOT NULL DEFAULT 'student',
  account_status public.account_status NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Super-admins and pending un-onboarded accounts may have NULL school_id;
  -- every active school-level user must belong to a school.
  CONSTRAINT profiles_school_assignment_check CHECK (
    role = 'super_admin'
    OR account_status = 'pending'
    OR school_id IS NOT NULL
  ),
  -- Supports composite foreign keys from tenant-scoped tables.
  CONSTRAINT profiles_id_school_unique UNIQUE (id, school_id)
);

CREATE TABLE public.academic_years (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES public.schools (id) ON DELETE CASCADE,
  year_name TEXT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT academic_years_name_not_blank CHECK (char_length(trim(year_name)) > 0),
  CONSTRAINT academic_years_date_order CHECK (end_date > start_date),
  CONSTRAINT academic_years_school_name_unique UNIQUE (school_id, year_name),
  -- Supports composite foreign keys from student_enrollments.
  CONSTRAINT academic_years_id_school_unique UNIQUE (id, school_id)
);

CREATE TABLE public.student_enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL REFERENCES public.schools (id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  academic_year_id UUID NOT NULL REFERENCES public.academic_years (id) ON DELETE CASCADE,
  class_name TEXT NOT NULL,
  section TEXT NOT NULL DEFAULT '',
  roll_number TEXT NOT NULL,
  enrollment_status public.enrollment_status NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT student_enrollments_class_not_blank CHECK (char_length(trim(class_name)) > 0),
  CONSTRAINT student_enrollments_roll_not_blank CHECK (char_length(trim(roll_number)) > 0),
  CONSTRAINT student_enrollments_one_per_year UNIQUE (academic_year_id, student_id),
  -- Cross-table tenant isolation: guarantees student, academic year, and enrollment share the same school_id.
  CONSTRAINT student_enrollments_student_school_fkey
    FOREIGN KEY (student_id, school_id)
    REFERENCES public.profiles (id, school_id)
    ON DELETE CASCADE,
  CONSTRAINT student_enrollments_year_school_fkey
    FOREIGN KEY (academic_year_id, school_id)
    REFERENCES public.academic_years (id, school_id)
    ON DELETE CASCADE
);

-- ---------------------------------------------------------------------------
-- 3. Indexes
-- ---------------------------------------------------------------------------

CREATE INDEX profiles_school_id_idx ON public.profiles (school_id);
CREATE INDEX profiles_school_role_idx ON public.profiles (school_id, role);
CREATE INDEX profiles_email_idx ON public.profiles (lower(email));

CREATE INDEX academic_years_school_id_idx ON public.academic_years (school_id);
CREATE UNIQUE INDEX academic_years_one_active_per_school_idx
  ON public.academic_years (school_id)
  WHERE is_active = true;

CREATE INDEX student_enrollments_school_id_idx ON public.student_enrollments (school_id);
CREATE INDEX student_enrollments_student_id_idx ON public.student_enrollments (student_id);
CREATE INDEX student_enrollments_year_class_idx
  ON public.student_enrollments (school_id, academic_year_id, class_name, section);

-- ---------------------------------------------------------------------------
-- 4. Lifecycle & Integrity Triggers
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER profiles_set_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Ensure only profiles with role = 'student' can be enrolled in student_enrollments.
CREATE OR REPLACE FUNCTION public.validate_student_enrollment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target_role public.user_role;
BEGIN
  SELECT p.role
  INTO target_role
  FROM public.profiles AS p
  WHERE p.id = NEW.student_id
    AND p.school_id = NEW.school_id;

  IF target_role IS NULL THEN
    RAISE EXCEPTION 'Student profile must belong to the target school before enrollment.';
  END IF;

  IF target_role <> 'student'::public.user_role THEN
    RAISE EXCEPTION 'Only users with the student role can be added to student_enrollments.';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER student_enrollments_validate_role
  BEFORE INSERT OR UPDATE OF student_id, school_id ON public.student_enrollments
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_student_enrollment();

-- Automatically provision a pending student profile when a new auth user signs up.
-- Client signup metadata cannot set elevated roles or school membership.
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (
    id,
    school_id,
    full_name,
    email,
    role,
    account_status
  )
  VALUES (
    NEW.id,
    NULL,
    COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''), ''),
    COALESCE(NEW.email, ''),
    'student'::public.user_role,
    'pending'::public.account_status
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_auth_user();

COMMIT;
