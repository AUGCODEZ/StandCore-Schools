import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Building2, Lock, Plus } from 'lucide-react';
import { useWorkspaceIdentity } from '../hooks/useWorkspaceIdentity';
import { createSchool, listSchools } from '../services';
import type { School } from '../types/database';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyModuleState } from '../components/ui/EmptyModuleState';

export function SchoolsManagementPage() {
  const { activeRole, canMutateRealData, isPreviewActive } = useWorkspaceIdentity();
  const [schoolsList, setSchoolsList] = useState<School[]>([]);
  const [name, setName] = useState('');
  const [schoolCode, setSchoolCode] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState('en');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadSchools = useCallback(async () => {
    if (!canMutateRealData || activeRole !== 'super_admin') {
      setSchoolsList([]);
      return;
    }
    const result = await listSchools();
    if (!result.error) {
      setSchoolsList(result.data);
    }
  }, [activeRole, canMutateRealData]);

  useEffect(() => {
    void loadSchools();
  }, [loadSchools]);

  if (activeRole !== 'super_admin') {
    return (
      <Card className="mx-auto max-w-xl space-y-2.5">
        <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
          <Lock className="h-4 w-4" aria-hidden="true" />
          <h2 className="text-sm font-semibold tracking-tight">Super Admin Only</h2>
        </div>
        <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
          School tenant creation is restricted to super-admin accounts.
        </p>
      </Card>
    );
  }

  const handleCreateSchool = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    if (!canMutateRealData) {
      setErrorMessage('Sign in as a super_admin to register a school.');
      return;
    }
    setIsSubmitting(true);
    const result = await createSchool({
      name,
      school_code: schoolCode,
      preferred_language: preferredLanguage,
    });
    setIsSubmitting(false);

    if (result.error) {
      setErrorMessage(result.error.message);
      return;
    }
    setName('');
    setSchoolCode('');
    void loadSchools();
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
          Schools
        </h2>
        <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
          Registered school tenants and school codes.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="overflow-hidden rounded-md border border-zinc-200 bg-white lg:col-span-7 dark:border-[#27272A] dark:bg-[#111113]">
          <div className="border-b border-zinc-200 px-4 py-2.5 dark:border-[#27272A]">
            <h3 className="text-xs font-semibold text-zinc-900 dark:text-[#FAFAFA]">
              Registered Schools
            </h3>
          </div>
          {isPreviewActive ? (
            <div className="p-4">
              <EmptyModuleState
                icon={Building2}
                title="Authentication required"
                description="Sign in as super_admin to view registered schools."
              />
            </div>
          ) : schoolsList.length === 0 ? (
            <div className="p-4">
              <EmptyModuleState
                icon={Building2}
                title="No schools"
                description="Register a school using the form."
              />
            </div>
          ) : (
            <ul className="divide-y divide-zinc-200 dark:divide-[#27272A]">
              {schoolsList.map((s) => (
                <li
                  key={s.id}
                  className="flex items-center justify-between px-4 py-2.5 text-xs"
                >
                  <div>
                    <div className="font-medium text-zinc-900 dark:text-[#FAFAFA]">
                      {s.name}
                    </div>
                    <div className="font-mono text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                      lang:{s.preferred_language}
                    </div>
                  </div>
                  <Badge variant="neutral">{s.school_code}</Badge>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="overflow-hidden rounded-md border border-zinc-200 bg-white lg:col-span-5 dark:border-[#27272A] dark:bg-[#111113]">
          <div className="border-b border-zinc-200 px-4 py-2.5 dark:border-[#27272A]">
            <h3 className="text-xs font-semibold text-zinc-900 dark:text-[#FAFAFA]">
              Register School
            </h3>
          </div>
          <form onSubmit={(e) => void handleCreateSchool(e)} className="space-y-3 p-4">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]">
                School Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Official school name"
                className="h-8 w-full rounded-md border border-zinc-200 bg-white px-3 text-xs text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]">
                  School Code
                </label>
                <input
                  type="text"
                  required
                  value={schoolCode}
                  onChange={(e) => setSchoolCode(e.target.value)}
                  placeholder="SCH-001"
                  className="h-8 w-full rounded-md border border-zinc-200 bg-white px-3 font-mono text-xs text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]">
                  Language
                </label>
                <input
                  type="text"
                  required
                  value={preferredLanguage}
                  onChange={(e) => setPreferredLanguage(e.target.value)}
                  placeholder="en"
                  className="h-8 w-full rounded-md border border-zinc-200 bg-white px-3 font-mono text-xs text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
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
              Create School
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
