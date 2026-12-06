# StandCore Schools — Database Architecture

This document describes the multi-school Supabase PostgreSQL architecture, Row Level Security (RLS) design, TypeScript types, and service modules created for StandCore Schools.

## 1. Migration Files

Schema and security definitions live in versioned SQL migrations under `supabase/migrations/`:

1. [`supabase/migrations/202612050001_initial_schema.sql`](../supabase/migrations/202612050001_initial_schema.sql)
   - Domain enums (`user_role`, `account_status`, `enrollment_status`)
   - Core tables (`schools`, `profiles`, `academic_years`, `student_enrollments`)
   - Composite foreign keys, uniqueness constraints, and query indexes
   - Triggers for `updated_at`, student enrollment role validation, and safe `auth.users` signup provisioning
2. [`supabase/migrations/202612050002_rls_and_security_policies.sql`](../supabase/migrations/202612050002_rls_and_security_policies.sql)
   - Anonymous privilege revocations (`REVOKE ALL ... FROM anon`)
   - `SECURITY DEFINER` helper functions with locked `search_path` (avoiding RLS recursion on `profiles`)
   - `BEFORE UPDATE` trigger (`guard_profile_sensitive_fields`) preventing role, `school_id`, email, and permission tampering
   - RLS enablement and role-scoped policies on all four tables
   - Atomic `set_active_academic_year` RPC function (`SECURITY INVOKER`)
3. [`supabase/migrations/202612050003_identity_and_permissions.sql`](../supabase/migrations/202612050003_identity_and_permissions.sql)
   - Adds `school_user_id` (unique per school) and `can_access_grievances` (explicit grievance queue permission flag) to `public.profiles`
   - Adds `profiles_grievance_access_role_check` blocking `student` and `teacher` roles from ever holding `can_access_grievances = true`
   - Adds `public.has_grievance_queue_access(target_school_id)` helper for future grievance RLS
   - Extends `guard_profile_sensitive_fields` so users cannot modify `school_user_id` or `can_access_grievances`, and only `principal` or `super_admin` can grant/revoke grievance queue access

---

## 2. Entity Relationship Overview

```text
auth.users (Supabase Auth)
   │ 1:1 (ON DELETE CASCADE)
   ▼
public.profiles ◄────────────────────────┐
   │ N:1 (school_id, ON DELETE RESTRICT) │ (student_id, school_id)
   ▼                                     │ composite FK
public.schools                           │
   │ 1:N (school_id, ON DELETE CASCADE)  │
   ▼                                     │
public.academic_years ◄──────────────────┤
   │                                     │ (academic_year_id, school_id)
   └─────────────────────────────────────┴─► public.student_enrollments
```

### Tables

#### `public.schools`
| Column | Type | Notes |
| --- | --- | --- |
| `id` | `UUID` | Primary key (`gen_random_uuid()`) |
| `name` | `TEXT` | Non-blank school display name |
| `school_code` | `TEXT` | Unique alphanumeric/underscore/hyphen code (`2..32` chars) |
| `logo_url` | `TEXT` | Optional logo URL |
| `preferred_language` | `TEXT` | Default `'en'` |
| `created_at` | `TIMESTAMPTZ` | Default `now()` |

#### `public.profiles`
| Column | Type | Notes |
| --- | --- | --- |
| `id` | `UUID` | Primary key referencing `auth.users(id)` (`ON DELETE CASCADE`) |
| `school_id` | `UUID` | Nullable reference to `public.schools(id)` (`ON DELETE RESTRICT`) |
| `full_name` | `TEXT` | Default `''` |
| `email` | `TEXT` | Default `''` |
| `role` | `public.user_role` | `student`, `teacher`, `administrator`, `principal`, `counsellor`, `super_admin` |
| `account_status` | `public.account_status` | `pending`, `active`, `suspended`, `inactive` (default `'pending'`) |
| `created_at` | `TIMESTAMPTZ` | Default `now()` |
| `updated_at` | `TIMESTAMPTZ` | Auto-updated via trigger |

- **Constraint `profiles_school_assignment_check`**: Active non-`super_admin` users must have a non-null `school_id`.
- **Constraint `profiles_id_school_unique`**: `UNIQUE (id, school_id)` enables tenant-enforcing composite foreign keys.

#### `public.academic_years`
| Column | Type | Notes |
| --- | --- | --- |
| `id` | `UUID` | Primary key (`gen_random_uuid()`) |
| `school_id` | `UUID` | References `public.schools(id)` (`ON DELETE CASCADE`) |
| `year_name` | `TEXT` | Unique per school (`UNIQUE (school_id, year_name)`) |
| `start_date` | `DATE` | Required |
| `end_date` | `DATE` | Must satisfy `end_date > start_date` |
| `is_active` | `BOOLEAN` | At most one active year per school via partial unique index |

#### `public.student_enrollments`
| Column | Type | Notes |
| --- | --- | --- |
| `id` | `UUID` | Primary key (`gen_random_uuid()`) |
| `school_id` | `UUID` | References `public.schools(id)` (`ON DELETE CASCADE`) |
| `student_id` | `UUID` | References `public.profiles(id)` (`ON DELETE CASCADE`) |
| `academic_year_id` | `UUID` | References `public.academic_years(id)` (`ON DELETE CASCADE`) |
| `class_name` | `TEXT` | Non-blank grade/class label |
| `section` | `TEXT` | Default `''` |
| `roll_number` | `TEXT` | Non-blank student roll number |
| `enrollment_status` | `public.enrollment_status` | `active`, `promoted`, `transferred`, `withdrawn`, `graduated` |
| `created_at` | `TIMESTAMPTZ` | Default `now()` |

- **Cross-table tenant integrity**: Composite foreign keys `(student_id, school_id)` and `(academic_year_id, school_id)` guarantee at the database level that an enrollment cannot link a student or academic year from another school.
- **Role integrity**: Trigger `student_enrollments_validate_role` rejects enrollments for non-`student` profiles.

---

## 3. Security & Multi-Tenant Isolation

1. **Zero Anonymous Access**: All table privileges are revoked from `anon`, and all RLS policies apply strictly `TO authenticated`.
2. **Active Account Gate**: Cross-row school access requires `account_status = 'active'`. Pending or suspended users can only view their own `profiles` row.
3. **Policy Summary**:
   - **`schools`**: Active members can `SELECT` only their own school; active `administrator`/`principal` can `UPDATE` their own school; only active `super_admin` can `INSERT` or `DELETE` schools or view all schools.
   - **`profiles`**: Users can `SELECT` their own row; active school staff (`teacher`, `counsellor`, `administrator`, `principal`) can `SELECT` profiles in their own school; students cannot enumerate other school profiles. Only school admins (within their school, excluding `super_admin`) or `super_admin` can create or manage other user profiles.
   - **`academic_years`**: Active school members can `SELECT` their own school's academic years; active school admins (`administrator`, `principal`) or `super_admin` can manage them.
   - **`student_enrollments`**: Active students can `SELECT` only their own enrollments within their school; active school staff can `SELECT` enrollments within their school; active school admins or `super_admin` can create/update/delete enrollments within their school.
4. **Privilege Escalation Prevention**:
   - `on_auth_user_created` always provisions new auth signups as `role = 'student'`, `account_status = 'pending'`, `school_id = NULL`, ignoring client-supplied metadata roles.
   - Both RLS `WITH CHECK` clauses and the `guard_profile_sensitive_fields` trigger block users from modifying their own `role`, `school_id`, `account_status`, or `email`, block school admins from altering `school_id` or assigning `super_admin`, and restrict `principal` role management to `principal` or `super_admin`.
   - Initial `super_admin` promotion must be performed directly via SQL/migration (where `auth.uid()` is `NULL`) or a trusted server environment.

---

## 4. Application Architecture (`src/`)

Database queries are decoupled from React components:

- `src/types/database.ts`: Typed `Database` schema, enum unions, and table row/insert/update types.
- `src/lib/supabase.ts`: Typed `createClient<Database>` instance and `checkSupabaseConnection()` health helper.
- `src/services/`:
  - `base.ts`: Shared `ServiceResult<T>` contract and error mapping.
  - `schools.service.ts`: School reads and management operations.
  - `profiles.service.ts`: Self-profile reads/updates and school-scoped user administration.
  - `academicYears.service.ts`: Academic year queries, updates, and `setActiveAcademicYear` RPC call.
  - `enrollments.service.ts`: Student enrollment queries and mutations.

---

## 5. Applying Migrations to Supabase

Apply the migrations in order against project `jrpbrknofssjlhcpaojd`:

- **Via Supabase Dashboard (SQL Editor)**:
  1. Run `supabase/migrations/202612050001_initial_schema.sql`
  2. Run `supabase/migrations/202612050002_rls_and_security_policies.sql`
  3. Run `supabase/migrations/202612050003_identity_and_permissions.sql`
- **Via Supabase CLI**:
  ```powershell
  npx supabase link --project-ref jrpbrknofssjlhcpaojd
  npx supabase db push
  npx supabase functions deploy school-auth-login
  npx supabase functions deploy admin-provision-user
  ```
