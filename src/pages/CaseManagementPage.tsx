import { Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useWorkspaceIdentity } from '../hooks/useWorkspaceIdentity';
import { Card } from '../components/ui/Card';
import { EmptyModuleState } from '../components/ui/EmptyModuleState';

export function CaseManagementPage() {
  const { activeRole, permissions } = useWorkspaceIdentity();

  if (activeRole !== 'counsellor' || !permissions.canAccessGrievances) {
    return (
      <Card className="mx-auto max-w-xl space-y-2.5">
        <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
          <Lock className="h-4 w-4" aria-hidden="true" />
          <h2 className="text-sm font-semibold tracking-tight">
            Permission Required
          </h2>
        </div>
        <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
          Confidential case notes require a counsellor account with{' '}
          <code className="font-mono">can_access_grievances</code> enabled.
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
          Case Notes
        </h2>
        <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
          Confidential notes and follow-ups for assigned student cases.
        </p>
      </div>

      <div className="flex items-center gap-2.5 rounded-md border border-zinc-200 bg-white px-3.5 py-2.5 text-xs dark:border-[#27272A] dark:bg-[#111113]">
        <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-500" />
        <span className="text-zinc-600 dark:text-[#A1A1AA]">
          Case files are restricted to assigned counsellors and school leadership.
        </span>
      </div>

      <Card>
        <EmptyModuleState
          icon={ShieldAlert}
          title="No assigned cases"
          description="Assigned student cases will appear here once the grievance schema is deployed."
        />
      </Card>
    </div>
  );
}
