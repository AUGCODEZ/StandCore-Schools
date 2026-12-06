import { useState } from 'react';
import { Megaphone, Plus } from 'lucide-react';
import { useWorkspaceIdentity } from '../hooks/useWorkspaceIdentity';
import { AnimatedTabs } from '../components/ui/AnimatedTabs';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyModuleState } from '../components/ui/EmptyModuleState';

const CATEGORIES = ['All', 'Academic', 'Operations', 'Student Life'] as const;

export function AnnouncementsPage() {
  const { activeRole } = useWorkspaceIdentity();
  const [selectedCategory, setSelectedCategory] =
    useState<(typeof CATEGORIES)[number]>('All');

  const canPublish =
    activeRole === 'teacher' ||
    activeRole === 'administrator' ||
    activeRole === 'principal' ||
    activeRole === 'super_admin';

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
            Announcements
          </h2>
          <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
            School notices, exam bulletins, and operational updates.
          </p>
        </div>

        {canPublish && (
          <Button disabled title="Notice composer opens in next milestone">
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Post Notice
          </Button>
        )}
      </div>

      <AnimatedTabs
        tabs={CATEGORIES}
        activeTab={selectedCategory}
        onChange={setSelectedCategory}
        ariaLabel="Announcement categories"
      />

      <Card>
        <EmptyModuleState
          icon={Megaphone}
          title={`No ${selectedCategory === 'All' ? '' : `${selectedCategory.toLowerCase()} `}notices`}
          description="School bulletins will appear here once the Announcements module is active."
        />
      </Card>
    </div>
  );
}
