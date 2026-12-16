import {
  Building2,
  Compass,
  KeyRound,
  Lock,
  QrCode,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useWorkspaceIdentity } from '../hooks/useWorkspaceIdentity';
import { Badge } from '../components/ui/Badge';
import { Card } from '../components/ui/Card';

interface SecuritySectionItem {
  id: string;
  title: string;
  badge: string;
  badgeVariant: 'emerald' | 'amber' | 'neutral';
  icon: typeof ShieldCheck;
  points: readonly string[];
}

const SECURITY_ARCHITECTURE_SECTIONS: readonly SecuritySectionItem[] = [
  {
    id: 'student-self-signup',
    title: 'Student Self-Registration (/register)',
    badge: 'STUDENT-ONLY LOCK',
    badgeVariant: 'emerald',
    icon: UserCheck,
    points: [
      'handle_new_auth_user() forces role = student on every public auth signup, ignoring any staff or admin metadata.',
      'Requires a valid active school code (or demo campus fallback SCH-TEST) and assigns a unique STU-XXXX school_user_id.',
      'Blocks signups into suspended schools and forces can_access_grievances = false and is_super_admin = false.',
    ],
  },
  {
    id: 'qr-class-invites',
    title: 'Classroom QR & Join Code Onboarding',
    badge: 'ATOMIC RPC',
    badgeVariant: 'emerald',
    icon: QrCode,
    points: [
      'school_invite_codes locks assigned_role = student, 1–500 max_uses bounds, expiry timestamp, and revocation control.',
      'RLS restricts invite management strictly to active principal and administrator accounts within the same school_id.',
      'redeem_school_invite_code() and signup trigger lock invite rows FOR UPDATE, log school_invite_redemptions, increment used_count atomically, and generate production QR URLs.',
    ],
  },
  {
    id: 'school-onboarding',
    title: 'Principal Workspace Self-Onboarding',
    badge: 'SERVICE ROLE',
    badgeVariant: 'neutral',
    icon: Building2,
    points: [
      'Register a School invokes register-school-workspace (SUPABASE_SERVICE_ROLE_KEY) with strict school_code regex (^[A-Z0-9-]{4,16}$) and 10+ char password validation.',
      'Creates the active school tenant, confirms the auth user (workspace_onboarding: true), and upserts PRI-1001 as active principal with is_super_admin = false.',
      'Automatically rolls back the school row and auth user on any step failure; forged client workspace_onboarding metadata yields a pending school-less student.',
    ],
  },
  {
    id: 'staff-provisioning',
    title: 'Staff Account Provisioning & Auth Gateway',
    badge: 'SERVER-SCOPED',
    badgeVariant: 'emerald',
    icon: KeyRound,
    points: [
      'Teacher, counsellor, and administrator accounts are created server-side via admin-provision-user, scoped to the verified caller school (or target school for Platform Super Admins).',
      'User ID logins (STU-XXXX / PRI-XXXX) authenticate via school-auth-login without account enumeration leaks.',
      'Suspended school campuses return HTTP 403 at login and fail current_user_is_active() DB checks across RLS policies.',
    ],
  },
  {
    id: 'multi-tenant-rls',
    title: 'Multi-Tenant RLS & Grievance Privacy Isolation',
    badge: 'RLS ENFORCED',
    badgeVariant: 'emerald',
    icon: ShieldCheck,
    points: [
      'Anonymous table access is revoked across schools, profiles, academic_years, community tables, grievances, school_invite_codes, and analytics.',
      'guard_profile_sensitive_fields() and guard_school_sensitive_fields() triggers prevent self-escalation of role, school_id, account_status, and is_super_admin.',
      'Grievance queues use SHA-256 reporter hashing and explicit can_access_grievances checks; Platform Super Admins have zero access to school grievance rows.',
    ],
  },
  {
    id: 'guest-telemetry',
    title: 'Guest Sandbox & Zero-PII Telemetry',
    badge: 'ZERO PII',
    badgeVariant: 'neutral',
    icon: Compass,
    points: [
      'Guest Mode (Student / Teacher / Principal switcher) operates strictly in browser memory with zero Supabase queries and disabled mutations.',
      'ingest-analytics ignores client-claimed school or role fields, derives tenant server-side from verified JWTs, and hashes daily session tokens via HMAC-SHA256.',
      'Super Admin visits are excluded automatically, and funnel counts never log prompt text, grievance titles/descriptions, or user emails.',
    ],
  },
];

export function PlatformConfigPage() {
  const { activeRole, permissions } = useWorkspaceIdentity();

  if (activeRole !== 'super_admin' && !permissions.isSuperAdmin) {
    return (
      <Card className="mx-auto max-w-xl space-y-2.5">
        <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
          <Lock className="h-4 w-4" aria-hidden="true" />
          <h2 className="text-sm font-semibold tracking-tight">
            Platform Super Admin Only
          </h2>
        </div>
        <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
          Security architecture documentation is restricted to Platform Super Admin accounts.
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 rounded-md border border-zinc-200 bg-white p-4 sm:flex-row sm:items-center dark:border-[#27272A] dark:bg-[#111113]">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
              Security Architecture
            </h2>
            <Badge variant="amber">TEMPORARY TAB</Badge>
          </div>
          <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
            Active safeguards governing self-serve student registration, classroom QR invites, principal school onboarding, staff provisioning, and RLS tenant isolation.
          </p>
        </div>
        <Badge variant="emerald">ALL CONTROLS ACTIVE</Badge>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {SECURITY_ARCHITECTURE_SECTIONS.map((section) => {
          const Icon = section.icon;
          return (
            <Card key={section.id} className="space-y-3">
              <div className="flex items-start justify-between gap-2 border-b border-zinc-200 pb-2.5 dark:border-[#27272A]">
                <div className="flex items-center gap-2">
                  <Icon
                    className="h-4 w-4 shrink-0 text-emerald-500"
                    aria-hidden="true"
                  />
                  <h3 className="text-xs font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                    {section.title}
                  </h3>
                </div>
                <Badge variant={section.badgeVariant}>{section.badge}</Badge>
              </div>

              <ul className="space-y-2 text-xs leading-relaxed text-zinc-600 dark:text-[#A1A1AA]">
                {section.points.map((point) => (
                  <li key={point} className="flex items-start gap-2">
                    <span
                      aria-hidden="true"
                      className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-500"
                    />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
