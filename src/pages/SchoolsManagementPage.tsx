import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Building2,
  Calendar,
  GraduationCap,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { useWorkspaceIdentity } from '../hooks/useWorkspaceIdentity';
import {
  getPlatformSchoolsOverview,
  setSchoolStatus,
  type PlatformSchoolOverview,
  type SchoolStatus,
} from '../services';
import {
  EditSchoolModal,
  OnboardSchoolModal,
  ProvisionSchoolLeaderModal,
} from '../components/schools/SchoolDirectoryModals';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyModuleState } from '../components/ui/EmptyModuleState';
import { StatCard } from '../components/ui/StatCard';

const STATUS_BADGE: Record<
  SchoolStatus,
  { label: string; variant: 'emerald' | 'amber' | 'rose' }
> = {
  active: { label: 'ACTIVE', variant: 'emerald' },
  pilot: { label: 'PILOT', variant: 'amber' },
  suspended: { label: 'SUSPENDED', variant: 'rose' },
};

function formatDateShort(isoString: string | null): string | null {
  if (!isoString) return null;
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function SchoolsManagementPage() {
  const { permissions, canMutateRealData, isPreviewActive } = useWorkspaceIdentity();
  const isPlatformSuperAdmin = permissions.isSuperAdmin === true;

  const [schoolsList, setSchoolsList] = useState<PlatformSchoolOverview[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [statusToggleId, setStatusToggleId] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | SchoolStatus>('all');

  const [isOnboardOpen, setIsOnboardOpen] = useState(false);
  const [editingSchool, setEditingSchool] = useState<PlatformSchoolOverview | null>(null);
  const [provisioningSchool, setProvisioningSchool] =
    useState<PlatformSchoolOverview | null>(null);

  const loadSchools = useCallback(async () => {
    if (!canMutateRealData || !isPlatformSuperAdmin) {
      setSchoolsList([]);
      return;
    }
    setIsLoading(true);
    setLoadError(null);
    const result = await getPlatformSchoolsOverview();
    setIsLoading(false);

    if (result.error) {
      setLoadError(result.error.message);
      return;
    }
    setSchoolsList(result.data);
  }, [canMutateRealData, isPlatformSuperAdmin]);

  useEffect(() => {
    void loadSchools();
  }, [loadSchools]);

  const filteredSchools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return schoolsList.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.school_code.toLowerCase().includes(q)
      );
    });
  }, [schoolsList, searchQuery, statusFilter]);

  const metrics = useMemo(() => {
    return schoolsList.reduce(
      (acc, item) => {
        acc.total += 1;
        if (item.status === 'active') acc.active += 1;
        if (item.status === 'pilot') acc.pilot += 1;
        if (item.status === 'suspended') acc.suspended += 1;
        acc.students += Number(item.student_count ?? 0);
        acc.facultyAndStaff +=
          Number(item.teacher_count ?? 0) + Number(item.staff_count ?? 0);
        return acc;
      },
      { total: 0, active: 0, pilot: 0, suspended: 0, students: 0, facultyAndStaff: 0 },
    );
  }, [schoolsList]);

  if (!isPlatformSuperAdmin) {
    return (
      <Card className="mx-auto max-w-xl space-y-2.5">
        <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
          <Lock className="h-4 w-4" aria-hidden="true" />
          <h2 className="text-sm font-semibold tracking-tight">
            Platform Super Admin Only
          </h2>
        </div>
        <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
          The Multi-Tenant School Directory is strictly restricted to StandCore Platform
          Super Admins (<code className="font-mono">is_super_admin = true</code>).
        </p>
      </Card>
    );
  }

  const handleStatusToggle = async (target: PlatformSchoolOverview) => {
    if (!canMutateRealData) return;
    const nextStatus: SchoolStatus =
      target.status === 'suspended' ? 'active' : 'suspended';

    setStatusToggleId(target.id);
    setActionMessage(null);
    setLoadError(null);
    const result = await setSchoolStatus(target.id, nextStatus);
    setStatusToggleId(null);

    if (result.error) {
      setLoadError(result.error.message);
      return;
    }

    setActionMessage(
      `${target.name} (${target.school_code}) marked ${nextStatus}.`,
    );
    void loadSchools();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
            School Directory
          </h2>
          <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
            Multi-tenant school lifecycle, aggregate campus counts, and initial leadership
            provisioning.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadSchools()}
            isLoading={isLoading}
            disabled={!canMutateRealData}
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            Refresh
          </Button>
          <Button
            size="sm"
            onClick={() => setIsOnboardOpen(true)}
            disabled={!canMutateRealData}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Onboard School
          </Button>
        </div>
      </div>

      {/* Aggregate Telemetry Strip (Zero Grievance Data) */}
      <div className="grid grid-cols-1 divide-y divide-zinc-200 overflow-hidden rounded-md border border-zinc-200 bg-white sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4 dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#111113]">
        <StatCard
          label="Schools"
          value={String(metrics.total)}
          sublabel={`${metrics.active} active · ${metrics.pilot} pilot · ${metrics.suspended} suspended`}
          icon={Building2}
          monoValue
        />
        <StatCard
          label="Active Students"
          value={String(metrics.students)}
          sublabel="Aggregate active learners"
          icon={GraduationCap}
          monoValue
        />
        <StatCard
          label="Teachers & Staff"
          value={String(metrics.facultyAndStaff)}
          sublabel="Active teachers, staff & principals"
          icon={Users}
          monoValue
        />
        <StatCard
          label="Grievance Privacy"
          value="ISOLATED"
          sublabel="Zero tenant grievance visibility"
          icon={ShieldCheck}
          monoValue
        />
      </div>

      {/* Search & Filter Bar */}
      <div className="flex flex-col justify-between gap-2.5 sm:flex-row sm:items-center">
        <div className="relative w-full sm:max-w-xs">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by school name or code…"
            className="h-8 w-full rounded-md border border-zinc-200 bg-white pr-3 pl-8 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {(['all', 'active', 'pilot', 'suspended'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`cursor-pointer rounded-md border px-2.5 py-1 font-mono text-[11px] capitalize transition-colors ${
                statusFilter === status
                  ? 'border-zinc-900 bg-zinc-900 text-white dark:border-[#FAFAFA] dark:bg-[#FAFAFA] dark:text-zinc-900'
                  : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-[#27272A] dark:bg-[#111113] dark:text-[#A1A1AA] dark:hover:bg-[#18181B]'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      {actionMessage && (
        <p className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
          {actionMessage}
        </p>
      )}

      {loadError && (
        <p className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
          {loadError}
        </p>
      )}

      {/* Multi-Tenant Directory Table */}
      <div className="overflow-hidden rounded-md border border-zinc-200 bg-white dark:border-[#27272A] dark:bg-[#111113]">
        {isPreviewActive ? (
          <div className="p-4">
            <EmptyModuleState
              icon={Building2}
              title="Authentication required"
              description="Sign in with a verified Platform Super Admin profile (is_super_admin = true) to inspect schools."
              statusLabel="AUTH REQUIRED"
            />
          </div>
        ) : filteredSchools.length === 0 ? (
          <div className="p-4">
            <EmptyModuleState
              icon={Building2}
              title={schoolsList.length === 0 ? 'No schools onboarded' : 'No matching schools'}
              description={
                schoolsList.length === 0
                  ? 'Use Onboard School to register your first campus.'
                  : 'Adjust the search or lifecycle filter.'
              }
            />
          </div>
        ) : (
          <>
            <div className="divide-y divide-zinc-200 md:hidden dark:divide-[#27272A]">
              {filteredSchools.map((s) => {
                const statusMeta = STATUS_BADGE[s.status];
                const pilotDate = formatDateShort(s.pilot_ends_at);
                const isToggling = statusToggleId === s.id;

                return (
                  <div key={s.id} className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-zinc-900 dark:text-[#FAFAFA]">
                          {s.name}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                          <span>{s.school_code}</span>
                          <span>&middot;</span>
                          <span>lang:{s.preferred_language}</span>
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                        {s.status === 'pilot' && pilotDate && (
                          <span className="font-mono text-[10px] text-zinc-500 dark:text-[#A1A1AA]">
                            Ends {pilotDate}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-2 rounded-md border border-zinc-200 bg-zinc-50/70 p-2.5 dark:border-[#27272A] dark:bg-[#09090B]">
                      <div>
                        <div className="font-mono text-[10px] uppercase text-zinc-400">AY</div>
                        <div className="truncate font-mono text-[11px] text-zinc-700 dark:text-zinc-300">
                          {s.active_academic_year ?? 'None'}
                        </div>
                      </div>
                      <div>
                        <div className="font-mono text-[10px] uppercase text-zinc-400">Students</div>
                        <div className="font-mono text-xs font-semibold tabular-nums text-zinc-900 dark:text-[#FAFAFA]">
                          {s.student_count}
                        </div>
                      </div>
                      <div>
                        <div className="font-mono text-[10px] uppercase text-zinc-400">Teachers</div>
                        <div className="font-mono text-xs font-semibold tabular-nums text-zinc-900 dark:text-[#FAFAFA]">
                          {s.teacher_count}
                        </div>
                      </div>
                      <div>
                        <div className="font-mono text-[10px] uppercase text-zinc-400">Staff</div>
                        <div className="font-mono text-xs font-semibold tabular-nums text-zinc-900 dark:text-[#FAFAFA]">
                          {s.staff_count}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => setProvisioningSchool(s)}
                        disabled={!canMutateRealData}
                      >
                        <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Leader</span>
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => setEditingSchool(s)}
                        disabled={!canMutateRealData}
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Edit</span>
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        className={
                          s.status === 'suspended'
                            ? undefined
                            : 'text-rose-600 hover:text-rose-700 dark:text-rose-400 dark:hover:text-rose-300'
                        }
                        onClick={() => void handleStatusToggle(s)}
                        isLoading={isToggling}
                        disabled={!canMutateRealData}
                      >
                        {s.status === 'suspended' ? (
                          <>
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Reactivate</span>
                          </>
                        ) : (
                          <>
                            <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Suspend</span>
                          </>
                        )}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:border-[#27272A] dark:text-[#A1A1AA]">
                    <th className="px-4 py-2.5 font-medium">School & Code</th>
                    <th className="px-4 py-2.5 font-medium">Lifecycle</th>
                    <th className="px-4 py-2.5 font-medium">Active AY</th>
                    <th className="px-4 py-2.5 font-medium">Students</th>
                    <th className="px-4 py-2.5 font-medium">Teachers</th>
                    <th className="px-4 py-2.5 font-medium">Staff</th>
                    <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 dark:divide-[#27272A]">
                  {filteredSchools.map((s) => {
                    const statusMeta = STATUS_BADGE[s.status];
                    const pilotDate = formatDateShort(s.pilot_ends_at);
                    const isToggling = statusToggleId === s.id;

                    return (
                      <tr
                        key={s.id}
                        className="transition-colors hover:bg-zinc-50 dark:hover:bg-[#18181B]/60"
                      >
                        <td className="px-4 py-3">
                          <div className="font-medium text-zinc-900 dark:text-[#FAFAFA]">
                            {s.name}
                          </div>
                          <div className="mt-0.5 flex items-center gap-2 font-mono text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                            <span>{s.school_code}</span>
                            <span>&middot;</span>
                            <span>lang:{s.preferred_language}</span>
                          </div>
                        </td>

                        <td className="px-4 py-3">
                          <div className="flex flex-col items-start gap-1">
                            <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                            {s.status === 'pilot' && pilotDate && (
                              <span className="inline-flex items-center gap-1 font-mono text-[10px] text-zinc-500 dark:text-[#A1A1AA]">
                                <Calendar className="h-2.5 w-2.5" aria-hidden="true" />
                                Ends {pilotDate}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3 font-mono text-[11px] text-zinc-600 dark:text-[#A1A1AA]">
                          {s.active_academic_year ?? 'Not configured'}
                        </td>

                        <td className="px-4 py-3 font-mono font-medium tabular-nums text-zinc-900 dark:text-[#FAFAFA]">
                          {s.student_count}
                        </td>

                        <td className="px-4 py-3 font-mono font-medium tabular-nums text-zinc-900 dark:text-[#FAFAFA]">
                          {s.teacher_count}
                        </td>

                        <td className="px-4 py-3 font-mono font-medium tabular-nums text-zinc-900 dark:text-[#FAFAFA]">
                          {s.staff_count}
                        </td>

                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={() => setProvisioningSchool(s)}
                              disabled={!canMutateRealData}
                              title="Provision initial Principal or Administrator"
                            >
                              <UserPlus className="h-3 w-3" aria-hidden="true" />
                              <span>Leader</span>
                            </Button>

                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={() => setEditingSchool(s)}
                              disabled={!canMutateRealData}
                              title="Edit school metadata"
                            >
                              <Pencil className="h-3 w-3" aria-hidden="true" />
                              <span>Edit</span>
                            </Button>

                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              className={
                                s.status === 'suspended'
                                  ? undefined
                                  : 'text-rose-600 hover:text-rose-700 dark:text-rose-400 dark:hover:text-rose-300'
                              }
                              onClick={() => void handleStatusToggle(s)}
                              isLoading={isToggling}
                              disabled={!canMutateRealData}
                            >
                              {s.status === 'suspended' ? (
                                <>
                                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                                  <span>Reactivate</span>
                                </>
                              ) : (
                                <>
                                  <Ban className="h-3 w-3" aria-hidden="true" />
                                  <span>Suspend</span>
                                </>
                              )}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <OnboardSchoolModal
        isOpen={isOnboardOpen}
        onClose={() => setIsOnboardOpen(false)}
        canMutateRealData={canMutateRealData}
        onSuccess={() => {
          setActionMessage('School onboarded successfully.');
          void loadSchools();
        }}
      />

      <EditSchoolModal
        isOpen={Boolean(editingSchool)}
        onClose={() => setEditingSchool(null)}
        school={editingSchool}
        canMutateRealData={canMutateRealData}
        onSuccess={() => {
          setActionMessage('School metadata updated.');
          void loadSchools();
        }}
      />

      <ProvisionSchoolLeaderModal
        isOpen={Boolean(provisioningSchool)}
        onClose={() => setProvisioningSchool(null)}
        school={provisioningSchool}
        canMutateRealData={canMutateRealData}
        onProvisioned={(created) => {
          setActionMessage(
            `Provisioned ${created.role} (${created.school_user_id ?? created.email}).`,
          );
          void loadSchools();
        }}
      />
    </div>
  );
}
