import { BarChart3, LineChart } from 'lucide-react';
import { Card } from '../components/ui/Card';
import { EmptyModuleState } from '../components/ui/EmptyModuleState';
import { MiniBarChart } from '../components/ui/MiniBarChart';

export function InsightsPage() {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
          Campus Insights
        </h2>
        <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
          Notice reach, survey participation, and event attendance for your school.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="overflow-hidden rounded-md border border-zinc-200 bg-white lg:col-span-6 dark:border-[#27272A] dark:bg-[#111113]">
          <div className="flex items-center gap-2 border-b border-zinc-200 px-3.5 py-2.5 dark:border-[#27272A]">
            <BarChart3 className="h-3.5 w-3.5 text-zinc-400" />
            <h3 className="text-xs font-semibold text-zinc-900 dark:text-[#FAFAFA]">
              Engagement Breakdown
            </h3>
          </div>
          <div className="p-3.5">
            <MiniBarChart
              items={[
                { label: 'Notices Read', value: 0, tone: 'emerald' },
                { label: 'Poll Votes', value: 0, tone: 'sky' },
                { label: 'Event RSVPs', value: 0, tone: 'amber' },
              ]}
              emptyCaption="Metrics appear once school modules collect activity."
            />
          </div>
        </div>

        <Card className="lg:col-span-6">
          <EmptyModuleState
            icon={LineChart}
            title="No term trends recorded"
            description="Term-over-term metrics will appear here once school data is recorded."
          />
        </Card>
      </div>
    </div>
  );
}
