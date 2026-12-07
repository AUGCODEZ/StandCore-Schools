import { Building2, Clock, LogOut, RefreshCw, ShieldAlert, UserX } from 'lucide-react';
import { useAuth, type AuthStatus } from '../../context/AuthContext';
import { AuthLayout } from '../../components/auth/AuthLayout';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';

interface AccountStatusGatePageProps {
  status: Extract<
    AuthStatus,
    'pending_approval' | 'suspended' | 'school_suspended' | 'inactive'
  >;
}

const STATUS_CONTENT = {
  pending_approval: {
    badge: 'PENDING',
    badgeVariant: 'amber' as const,
    Icon: Clock,
    title: 'Account awaiting school approval',
    subtitle: 'Your profile has not been activated or linked to a school yet.',
    guidance:
      'Contact your school office to activate your account and assign your school.',
  },
  suspended: {
    badge: 'SUSPENDED',
    badgeVariant: 'rose' as const,
    Icon: ShieldAlert,
    title: 'Account suspended',
    subtitle: 'Access to StandCore Schools is currently restricted.',
    guidance: 'Contact your school administrator or principal for review.',
  },
  school_suspended: {
    badge: 'SCHOOL SUSPENDED',
    badgeVariant: 'rose' as const,
    Icon: Building2,
    title: 'School access suspended',
    subtitle: 'This school tenant is currently suspended on StandCore Schools.',
    guidance:
      'All sign-ins and campus data access for this school are paused until a StandCore Platform Super Admin reactivates the tenant.',
  },
  inactive: {
    badge: 'INACTIVE',
    badgeVariant: 'neutral' as const,
    Icon: UserX,
    title: 'Account inactive',
    subtitle: 'This account is marked inactive.',
    guidance: 'Contact your school administrator to reactivate your access.',
  },
};

export function AccountStatusGatePage({ status }: AccountStatusGatePageProps) {
  const { user, profile, school, reloadProfile, signOut, isLoading } = useAuth();
  const content = STATUS_CONTENT[status];
  const Icon = content.Icon;

  return (
    <AuthLayout title={content.title} subtitle={content.subtitle}>
      <div className="space-y-4">
        <div className="flex items-center justify-between rounded-md border border-zinc-200 bg-zinc-50 p-3 dark:border-[#27272A] dark:bg-[#09090B]">
          <div className="flex min-w-0 items-center gap-2.5">
            <Icon
              className="h-4 w-4 shrink-0 text-zinc-500 dark:text-[#A1A1AA]"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <div className="truncate font-mono text-xs font-medium text-zinc-900 dark:text-[#FAFAFA]">
                {profile?.email ?? user?.email ?? 'Authenticated user'}
              </div>
              <div className="text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                {status === 'school_suspended' && school
                  ? `${school.name} (${school.school_code})`
                  : 'Access restricted'}
              </div>
            </div>
          </div>

          <Badge variant={content.badgeVariant}>{content.badge}</Badge>
        </div>

        <p className="text-xs leading-relaxed text-zinc-500 dark:text-[#A1A1AA]">
          {content.guidance}
        </p>

        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            variant="secondary"
            className="flex-1"
            onClick={() => void reloadProfile()}
            isLoading={isLoading}
            loadingText="Checking…"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Check Status
          </Button>

          <Button
            variant="ghost"
            className="flex-1"
            onClick={() => void signOut()}
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Sign Out
          </Button>
        </div>
      </div>
    </AuthLayout>
  );
}
