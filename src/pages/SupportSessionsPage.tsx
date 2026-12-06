import { CalendarClock } from 'lucide-react';
import { Card } from '../components/ui/Card';
import { EmptyModuleState } from '../components/ui/EmptyModuleState';

export function SupportSessionsPage() {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
          Support Sessions
        </h2>
        <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
          Student counselling appointments and check-ins.
        </p>
      </div>

      <Card>
        <EmptyModuleState
          icon={CalendarClock}
          title="No scheduled sessions"
          description="Counselling appointments will appear here once session scheduling is active."
        />
      </Card>
    </div>
  );
}
