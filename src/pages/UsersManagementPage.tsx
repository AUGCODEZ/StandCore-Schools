import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  FileSpreadsheet,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspaceIdentity } from '../hooks/useWorkspaceIdentity';
import { feedbackVariants } from '../lib/motion';
import {
  listSchoolProfiles,
  listSchools,
  provisionSchoolAccount,
  updateSchoolUserProfile,
} from '../services';
import type { AccountStatus, Profile, School, UserRole } from '../types/database';
import { AnimatedTabs } from '../components/ui/AnimatedTabs';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyModuleState } from '../components/ui/EmptyModuleState';

const USER_TABS = ['Directory', 'Provision Account', 'Bulk CSV'] as const;

export function UsersManagementPage() {
  const { school, profile } = useAuth();
  const { activeRole, permissions, canMutateRealData, isPreviewActive } =
    useWorkspaceIdentity();
  const isPlatformSuperAdmin = permissions.isSuperAdmin === true;

  const [activeTab, setActiveTab] =
    useState<(typeof USER_TABS)[number]>('Directory');
  const [profilesList, setProfilesList] = useState<Profile[]>([]);
  const [schoolsList, setSchoolsList] = useState<School[]>([]);
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>('');
  const [isLoadingList, setIsLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [schoolUserId, setSchoolUserId] = useState('');
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [role, setRole] = useState<Exclude<UserRole, 'super_admin'>>('student');
  const [canAccessGrievances, setCanAccessGrievances] = useState(false);
  const [isProvisioning, setIsProvisioning] = useState(false);
  const [provisionSuccess, setProvisionSuccess] = useState<string | null>(null);
  const [provisionError, setProvisionError] = useState<string | null>(null);

  const effectiveSchoolId = isPlatformSuperAdmin
    ? selectedSchoolId || school?.id || ''
    : school?.id || '';

  useEffect(() => {
    if (!canMutateRealData || !isPlatformSuperAdmin) {
      setSchoolsList([]);
      return;
    }
    void listSchools().then((result) => {
      if (!result.error) {
        setSchoolsList(result.data);
        setSelectedSchoolId((prev) => prev || school?.id || result.data[0]?.id || '');
      }
    });
  }, [canMutateRealData, isPlatformSuperAdmin, school?.id]);

  const loadProfiles = useCallback(async () => {
    if (!canMutateRealData || !effectiveSchoolId) {
      setProfilesList([]);
      return;
    }
    setIsLoadingList(true);
    setListError(null);
    const result = await listSchoolProfiles(effectiveSchoolId);
    setIsLoadingList(false);
    if (result.error) {
      setListError(result.error.message);
      return;
    }
    setProfilesList(result.data);
  }, [canMutateRealData, effectiveSchoolId]);

  useEffect(() => {
    void loadProfiles();
  }, [loadProfiles]);

  if (
    activeRole !== 'administrator' &&
    activeRole !== 'super_admin' &&
    !isPlatformSuperAdmin
  ) {
    return (
      <Card className="mx-auto max-w-xl space-y-2.5">
        <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
          <Lock className="h-4 w-4" aria-hidden="true" />
          <h2 className="text-sm font-semibold tracking-tight">Restricted</h2>
        </div>
        <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
          School user directory and account provisioning require an active
          administrator or super-admin profile.
        </p>
      </Card>
    );
  }

  const handleProvisionSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setProvisionError(null);
    setProvisionSuccess(null);

    if (!canMutateRealData) {
      setProvisionError('Sign in as an active administrator to create accounts.');
      return;
    }

    setIsProvisioning(true);
    const result = await provisionSchoolAccount({
      fullName,
      email,
      schoolUserId: schoolUserId || undefined,
      temporaryPassword,
      role,
      schoolId: effectiveSchoolId || undefined,
      canAccessGrievances:
        (role === 'counsellor' || role === 'administrator' || role === 'principal') &&
        canAccessGrievances,
    });
    setIsProvisioning(false);

    if (result.error) {
      setProvisionError(result.error.message);
      return;
    }

    setProvisionSuccess(`Created account: ${result.data.email}`);
    setFullName('');
    setEmail('');
    setSchoolUserId('');
    setTemporaryPassword('');
    setCanAccessGrievances(false);
    void loadProfiles();
  };

  const handleStatusToggle = async (target: Profile, nextStatus: AccountStatus) => {
    if (!canMutateRealData || !target.school_id || target.id === profile?.id) {
      return;
    }
    const result = await updateSchoolUserProfile(target.id, target.school_id, {
      account_status: nextStatus,
    });
    if (!result.error) {
      void loadProfiles();
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
            {isPlatformSuperAdmin || activeRole === 'super_admin'
              ? 'Tenant Accounts'
              : 'School Users'}
          </h2>
          <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
            School-issued user accounts, roles, and access status.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {isPlatformSuperAdmin && schoolsList.length > 0 && (
            <select
              aria-label="Filter by school"
              value={effectiveSchoolId}
              onChange={(e) => setSelectedSchoolId(e.target.value)}
              className="h-8 rounded-md border border-zinc-200 bg-white px-2.5 text-xs text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA]"
            >
              {schoolsList.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.school_code} — {item.name}
                </option>
              ))}
            </select>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadProfiles()}
            isLoading={isLoadingList}
            disabled={!canMutateRealData}
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            Refresh
          </Button>
        </div>
      </div>

      <AnimatedTabs
        tabs={USER_TABS}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="User management tabs"
      />

      {activeTab === 'Directory' && (
        <div className="overflow-hidden rounded-md border border-zinc-200 bg-white dark:border-[#27272A] dark:bg-[#111113]">
          {isPreviewActive ? (
            <div className="p-4">
              <EmptyModuleState
                icon={Users}
                title="Directory requires authentication"
                description="Sign in with a verified administrator account to list school profiles."
                statusLabel="AUTH REQUIRED"
              />
            </div>
          ) : listError ? (
            <p className="p-4 text-xs text-rose-600 dark:text-rose-400">{listError}</p>
          ) : profilesList.length === 0 ? (
            <div className="p-4">
              <EmptyModuleState
                icon={Users}
                title="No school profiles found"
                description="Create student, teacher, or staff accounts in Provision Account."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:border-[#27272A] dark:text-[#A1A1AA]">
                    <th className="px-4 py-2.5 font-medium">Name</th>
                    <th className="px-4 py-2.5 font-medium">User ID</th>
                    <th className="px-4 py-2.5 font-medium">Email</th>
                    <th className="px-4 py-2.5 font-medium">Role</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 dark:divide-[#27272A]">
                  {profilesList.map((row) => (
                    <tr
                      key={row.id}
                      className="transition-colors hover:bg-zinc-50 dark:hover:bg-[#18181B]/60"
                    >
                      <td className="px-4 py-2.5 font-medium text-zinc-900 dark:text-[#FAFAFA]">
                        {row.full_name || '—'}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-zinc-500 dark:text-[#A1A1AA]">
                        {row.school_user_id ?? '—'}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-zinc-600 dark:text-[#A1A1AA]">
                        {row.email}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge variant="neutral">{row.role}</Badge>
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge
                          variant={
                            row.account_status === 'active'
                              ? 'emerald'
                              : row.account_status === 'suspended'
                                ? 'rose'
                                : 'amber'
                          }
                        >
                          {row.account_status}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[11px]">
                        {row.id !== profile?.id && row.role !== 'super_admin' && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleStatusToggle(
                                row,
                                row.account_status === 'active' ? 'suspended' : 'active',
                              )
                            }
                            className="cursor-pointer font-medium text-emerald-600 hover:text-emerald-500 dark:text-emerald-400"
                          >
                            {row.account_status === 'active' ? 'Suspend' : 'Activate'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === 'Provision Account' && (
        <Card className="max-w-2xl space-y-4">
          <div className="flex items-start gap-2.5 border-b border-zinc-200 pb-3 dark:border-[#27272A]">
            <UserPlus
              className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400"
              aria-hidden="true"
            />
            <div>
              <h3 className="text-xs font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                Create School Account
              </h3>
              <p className="text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                Server-side provisioning bound to your verified school via{' '}
                <code className="font-mono">admin-provision-user</code>.
              </p>
            </div>
          </div>

          <form onSubmit={(e) => void handleProvisionSubmit(e)} className="space-y-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Full name"
                  className="h-8 w-full rounded-md border border-zinc-200 bg-white px-3 text-xs text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]">
                  School User ID
                </label>
                <input
                  type="text"
                  value={schoolUserId}
                  onChange={(e) => setSchoolUserId(e.target.value)}
                  placeholder="STU-001"
                  className="h-8 w-full rounded-md border border-zinc-200 bg-white px-3 font-mono text-xs text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]">
                  Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="user@school.edu"
                  className="h-8 w-full rounded-md border border-zinc-200 bg-white px-3 text-xs text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]">
                  Role
                </label>
                <select
                  value={role}
                  onChange={(e) =>
                    setRole(e.target.value as Exclude<UserRole, 'super_admin'>)
                  }
                  className="h-8 w-full rounded-md border border-zinc-200 bg-white px-2.5 text-xs text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                >
                  <option value="student">Student</option>
                  <option value="teacher">Teacher</option>
                  <option value="counsellor">Counsellor</option>
                  <option value="administrator">Administrator</option>
                  {(isPlatformSuperAdmin || activeRole === 'super_admin') && (
                    <option value="principal">Principal</option>
                  )}
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]">
                Temporary Password (min 10 chars)
              </label>
              <input
                type="password"
                required
                minLength={10}
                value={temporaryPassword}
                onChange={(e) => setTemporaryPassword(e.target.value)}
                placeholder="Initial password"
                className="h-8 w-full rounded-md border border-zinc-200 bg-white px-3 text-xs text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
              />
            </div>

            {(role === 'counsellor' ||
              role === 'administrator' ||
              role === 'principal') && (
              <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-[#A1A1AA]">
                <input
                  type="checkbox"
                  checked={canAccessGrievances}
                  onChange={(e) => setCanAccessGrievances(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-zinc-300 text-emerald-600"
                />
                <span>Grant grievance queue access (principal/super-admin only)</span>
              </label>
            )}

            <AnimatePresence>
              {provisionError && (
                <motion.p
                  variants={feedbackVariants}
                  initial="hidden"
                  animate="visible"
                  exit="exit"
                  className="overflow-hidden rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                >
                  {provisionError}
                </motion.p>
              )}
              {provisionSuccess && (
                <motion.p
                  variants={feedbackVariants}
                  initial="hidden"
                  animate="visible"
                  exit="exit"
                  className="overflow-hidden rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
                >
                  {provisionSuccess}
                </motion.p>
              )}
            </AnimatePresence>

            <Button
              type="submit"
              isLoading={isProvisioning}
              loadingText="Creating…"
              disabled={!canMutateRealData}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Create Account
            </Button>
          </form>
        </Card>
      )}

      {activeTab === 'Bulk CSV' && (
        <Card className="space-y-3">
          <div className="flex items-start gap-2.5">
            <FileSpreadsheet
              className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400"
              aria-hidden="true"
            />
            <div>
              <h3 className="text-xs font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                CSV Onboarding Format
              </h3>
              <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
                Supports student, teacher, and counsellor imports via{' '}
                <code className="font-mono">validateCsvOnboardingRows</code>.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 font-mono text-[11px] text-zinc-600 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#A1A1AA]">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
            <span>
              email, full_name, school_user_id, role, class_name, section, roll_number
            </span>
          </div>
        </Card>
      )}
    </div>
  );
}
