import { useState } from 'react';
import { BarChart3, Plus } from 'lucide-react';
import { useWorkspaceIdentity } from '../hooks/useWorkspaceIdentity';
import { AnimatedTabs } from '../components/ui/AnimatedTabs';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyModuleState } from '../components/ui/EmptyModuleState';

const POLL_TABS = ['Active', 'Closed'] as const;

export function PollsPage() {
  const { activeRole } = useWorkspaceIdentity();
  const [activeTab, setActiveTab] = useState<(typeof POLL_TABS)[number]>('Active');

  const canCreatePoll =
    activeRole === 'teacher' ||
    activeRole === 'administrator' ||
    activeRole === 'principal' ||
    activeRole === 'super_admin';

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
            Polls &amp; Surveys
          </h2>
          <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
            Student feedback polls and school surveys.
          </p>
        </div>

        {canCreatePoll && (
          <Button disabled title="Poll builder opens in next milestone">
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Create Poll
          </Button>
        )}
      </div>

      <AnimatedTabs
        tabs={POLL_TABS}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="Poll status tabs"
      />

      <Card>
        <EmptyModuleState
          icon={BarChart3}
          title={`No ${activeTab.toLowerCase()} polls`}
          description="Open polls and survey results will appear here once the Polls module is active."
        />
      </Card>
    </div>
  );
}
