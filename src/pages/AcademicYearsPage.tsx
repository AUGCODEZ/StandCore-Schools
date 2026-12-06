import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CalendarDays, Lock, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspaceIdentity } from '../hooks/useWorkspaceIdentity';
import {
  createAcademicYear,
  listAcademicYearsBySchool,
  setActiveAcademicYear,
} from '../services';
import type { AcademicYear } from '../types/database';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyModuleState } from '../components/ui/EmptyModuleState';

export function AcademicYearsPage() {
  const { school, reloadProfile } = useAuth();
  const { activeRole, canMutateRealData, isPreviewActive } = useWorkspaceIdentity();

  const [years, setYears] = useState<AcademicYear[]>([]);
  const [yearName, setYearName] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadYears = useCallback(async () => {
    if (!canMutateRealData || !school?.id) {
      setYears([]);
      return;
    }
    const result = await listAcademicYearsBySchool(school.id);
    if (!result.error) {
      setYears(result.data);
    }
  }, [canMutateRealData, school?.id]);

  useEffect(() => {
    void loadYears();
  }, [loadYears]);

  if (activeRole !== 'administrator' && activeRole !== 'super_admin') {
    return (
      <Card className="mx-auto max-w-xl space-y-2.5">
        <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
          <Lock className="h-4 w-4" aria-hidden="true" />
          <h2 className="text-sm font-semibold tracking-tight">Restricted</h2>
        </div>
        <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
          Academic year management is restricted to school administrators.
        </p>
      </Card>
    );
  }

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    if (!canMutateRealData || !school?.id) {
      setErrorMessage('Sign in as a school administrator first.');
      return;
    }
    setIsSubmitting(true);
    const result = await createAcademicYear({
      school_id: school.id,
      year_name: yearName,
      start_date: startDate,
      end_date: endDate,
      is_active: false,
    });
    setIsSubmitting(false);

    if (result.error) {
      setErrorMessage(result.error.message);
      return;
    }
    setYearName('');
    setStartDate('');
    setEndDate('');
    void loadYears();
  };

  const handleActivate = async (yearId: string) => {
    if (!canMutateRealData || !school?.id) return;
    const result = await setActiveAcademicYear(school.id, yearId);
    if (!result.error) {
      await loadYears();
      await reloadProfile();
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
          Academic Years
        </h2>
        <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
          Configure school terms and the active academic year.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="overflow-hidden rounded-md border border-zinc-200 bg-white lg:col-span-7 dark:border-[#27272A] dark:bg-[#111113]">
          <div className="border-b border-zinc-200 px-4 py-2.5 dark:border-[#27272A]">
            <h3 className="text-xs font-semibold text-zinc-900 dark:text-[#FAFAFA]">
              Configured Years
            </h3>
          </div>

          {isPreviewActive ? (
            <div className="p-4">
              <EmptyModuleState
                icon={CalendarDays}
                title="Authentication required"
                description="Sign in as a school administrator to manage academic years."
              />
            </div>
          ) : years.length === 0 ? (
            <div className="p-4">
              <EmptyModuleState
                icon={CalendarDays}
                title="No academic years"
                description="Add an academic year using the form."
              />
            </div>
          ) : (
            <ul className="divide-y divide-zinc-200 dark:divide-[#27272A]">
              {years.map((year) => (
                <li
                  key={year.id}
                  className="flex items-center justify-between px-4 py-2.5 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2 font-mono font-medium text-zinc-900 dark:text-[#FAFAFA]">
                      <span>{year.year_name}</span>
                      {year.is_active && <Badge variant="emerald">ACTIVE</Badge>}
                    </div>
                    <p className="mt-0.5 font-mono text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                      {year.start_date} &rarr; {year.end_date}
                    </p>
                  </div>
                  {!year.is_active && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void handleActivate(year.id)}
                    >
                      Set Active
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="overflow-hidden rounded-md border border-zinc-200 bg-white lg:col-span-5 dark:border-[#27272A] dark:bg-[#111113]">
          <div className="border-b border-zinc-200 px-4 py-2.5 dark:border-[#27272A]">
            <h3 className="text-xs font-semibold text-zinc-900 dark:text-[#FAFAFA]">
              New Academic Year
            </h3>
          </div>
          <form onSubmit={(e) => void handleCreate(e)} className="space-y-3 p-4">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]">
                Year Name
              </label>
              <input
                type="text"
                required
                value={yearName}
                onChange={(e) => setYearName(e.target.value)}
                placeholder="2026-2027"
                className="h-8 w-full rounded-md border border-zinc-200 bg-white px-3 font-mono text-xs text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]">
                  Start Date
                </label>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="h-8 w-full rounded-md border border-zinc-200 bg-white px-2.5 font-mono text-xs text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]">
                  End Date
                </label>
                <input
                  type="date"
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="h-8 w-full rounded-md border border-zinc-200 bg-white px-2.5 font-mono text-xs text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                />
              </div>
            </div>

            {errorMessage && (
              <p className="text-xs text-rose-600 dark:text-rose-400">
                {errorMessage}
              </p>
            )}

            <Button
              type="submit"
              isLoading={isSubmitting}
              disabled={!canMutateRealData}
              className="w-full"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Create Academic Year
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
