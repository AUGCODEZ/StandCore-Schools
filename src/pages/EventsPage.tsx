import { useState } from 'react';
import { CalendarDays, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspaceIdentity } from '../hooks/useWorkspaceIdentity';
import { AnimatedTabs } from '../components/ui/AnimatedTabs';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyModuleState } from '../components/ui/EmptyModuleState';

const EVENT_VIEWS = ['Upcoming', 'Past'] as const;

export function EventsPage() {
  const { activeAcademicYear } = useAuth();
  const { activeRole } = useWorkspaceIdentity();
  const [selectedView, setSelectedView] =
    useState<(typeof EVENT_VIEWS)[number]>('Upcoming');

  const canSchedule =
    activeRole === 'teacher' ||
    activeRole === 'administrator' ||
    activeRole === 'principal' ||
    activeRole === 'super_admin';

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
            Events
          </h2>
          <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
            School assemblies, term dates, and campus events.
          </p>
        </div>

        {canSchedule && (
          <Button disabled title="Event scheduling opens in next milestone">
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add Event
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-8">
          <AnimatedTabs
            tabs={EVENT_VIEWS}
            activeTab={selectedView}
            onChange={setSelectedView}
            ariaLabel="Event schedule filter"
          />

          <Card>
            <EmptyModuleState
              icon={CalendarDays}
              title={`No ${selectedView.toLowerCase()} events`}
              description="School calendar events will appear here once scheduled."
            />
          </Card>
        </div>

        <div className="lg:col-span-4">
          <div className="overflow-hidden rounded-md border border-zinc-200 bg-white dark:border-[#27272A] dark:bg-[#111113]">
            <div className="border-b border-zinc-200 px-3.5 py-2.5 dark:border-[#27272A]">
              <h3 className="text-xs font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
                Academic Year Window
              </h3>
            </div>
            {activeAcademicYear ? (
              <dl className="divide-y divide-zinc-200 text-xs dark:divide-[#27272A]">
                <div className="flex items-center justify-between px-3.5 py-2">
                  <dt className="text-zinc-500 dark:text-[#A1A1AA]">Year</dt>
                  <dd className="font-mono font-medium text-zinc-900 dark:text-[#FAFAFA]">
                    {activeAcademicYear.year_name}
                  </dd>
                </div>
                <div className="flex items-center justify-between px-3.5 py-2">
                  <dt className="text-zinc-500 dark:text-[#A1A1AA]">Start</dt>
                  <dd className="font-mono font-medium text-zinc-900 dark:text-[#FAFAFA]">
                    {activeAcademicYear.start_date}
                  </dd>
                </div>
                <div className="flex items-center justify-between px-3.5 py-2">
                  <dt className="text-zinc-500 dark:text-[#A1A1AA]">End</dt>
                  <dd className="font-mono font-medium text-zinc-900 dark:text-[#FAFAFA]">
                    {activeAcademicYear.end_date}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="px-3.5 py-4 text-xs text-zinc-500 dark:text-[#A1A1AA]">
                No active academic year linked.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
