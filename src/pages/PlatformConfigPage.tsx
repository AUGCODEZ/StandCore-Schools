import { Lock, Server, ShieldCheck } from 'lucide-react';
import { useWorkspaceIdentity } from '../hooks/useWorkspaceIdentity';
import { Badge } from '../components/ui/Badge';
import { Card } from '../components/ui/Card';

export function PlatformConfigPage() {
  const { activeRole } = useWorkspaceIdentity();

  if (activeRole !== 'super_admin') {
    return (
      <Card className="mx-auto max-w-xl space-y-2.5">
        <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
          <Lock className="h-4 w-4" aria-hidden="true" />
          <h2 className="text-sm font-semibold tracking-tight">Super Admin Only</h2>
        </div>
        <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
          Platform configuration is restricted to super-admin accounts.
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
          Platform Configuration
        </h2>
        <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
          Security policies and backend service status.
        </p>
      </div>

      <div className="grid grid-cols-1 divide-y divide-zinc-200 overflow-hidden rounded-md border border-zinc-200 bg-white md:grid-cols-2 md:divide-x md:divide-y-0 dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#111113]">
        <div className="space-y-2.5 p-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-500" />
            <h3 className="text-xs font-semibold text-zinc-900 dark:text-[#FAFAFA]">
              RLS &amp; Auth Controls
            </h3>
          </div>
          <ul className="space-y-1.5 font-mono text-[11px] text-zinc-600 dark:text-[#A1A1AA]">
            <li>&bull; Public signup disabled; new users default to pending</li>
            <li>&bull; Anonymous table access revoked</li>
            <li>&bull; Grievance queue gated by can_access_grievances</li>
            <li>&bull; Profile escalation blocked by DB trigger</li>
          </ul>
        </div>

        <div className="space-y-2.5 p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Server className="h-4 w-4 text-zinc-400" />
              <h3 className="text-xs font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                Gateway &amp; Access Rules
              </h3>
            </div>
            <Badge variant="neutral">RLS ENFORCED</Badge>
          </div>
          <p className="font-mono text-xs text-zinc-500 dark:text-[#A1A1AA]">
            School-scoped JWT verification active across Edge Functions and REST endpoints.
          </p>
        </div>
      </div>
    </div>
  );
}
