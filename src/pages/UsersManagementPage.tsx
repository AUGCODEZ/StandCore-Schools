import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Ban,
  Check,
  Copy,
  FileSpreadsheet,
  Link2,
  Lock,
  Plus,
  QrCode,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspaceIdentity } from '../hooks/useWorkspaceIdentity';
import {
  GUEST_READONLY_NOTICE,
  GUEST_SAMPLE_DIRECTORY_PROFILES,
  GUEST_SAMPLE_INVITE_CODES,
  GUEST_SAMPLE_SCHOOL,
} from '../lib/guestDemoData';
import { feedbackVariants, tabContentVariants } from '../lib/motion';
import {
  buildInviteJoinUrl,
  createSchoolInviteCode,
  getInviteComputedStatus,
  listSchoolInviteCodes,
  listSchoolProfiles,
  listSchools,
  provisionSchoolAccount,
  revokeSchoolInviteCode,
  updateSchoolUserProfile,
  type InviteExpiryPreset,
} from '../services';
import type {
  AccountStatus,
  Profile,
  School,
  SchoolInviteCode,
  UserRole,
} from '../types/database';
import { AnimatedTabs } from '../components/ui/AnimatedTabs';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyModuleState } from '../components/ui/EmptyModuleState';
import { ClassroomJoinPassModal } from '../components/users/ClassroomJoinPassModal';

export const USER_TABS = [
  'Directory',
  'Class Join Codes & QR',
  'Provision Account',
  'Bulk CSV',
] as const;

export type UsersManagementTab = (typeof USER_TABS)[number];

interface UsersManagementPageProps {
  initialTab?: UsersManagementTab;
  initialOpenInviteId?: string | null;
}

function formatExpiryDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `Expires ${d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })}`;
}

export function hasUsersManagementAccess(params: {
  activeRole: UserRole;
  isPlatformSuperAdmin: boolean;
}): boolean {
  return (
    params.activeRole === 'principal' ||
    params.activeRole === 'administrator' ||
    params.activeRole === 'super_admin' ||
    params.isPlatformSuperAdmin
  );
}

export function UsersManagementPage({
  initialTab = 'Directory',
  initialOpenInviteId = null,
}: UsersManagementPageProps = {}) {
  const { user, school, profile } = useAuth();
  const {
    activeRole,
    permissions,
    canMutateRealData,
    isPreviewActive,
    isGuestMode,
  } = useWorkspaceIdentity();
  const isPlatformSuperAdmin = permissions.isSuperAdmin === true;

  const [activeTab, setActiveTab] = useState<UsersManagementTab>(initialTab);
  const [profilesList, setProfilesList] = useState<Profile[]>([]);
  const [schoolsList, setSchoolsList] = useState<School[]>([]);
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>('');
  const [isLoadingList, setIsLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  // Provision Account state
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [schoolUserId, setSchoolUserId] = useState('');
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [role, setRole] = useState<Exclude<UserRole, 'super_admin'>>('student');
  const [canAccessGrievances, setCanAccessGrievances] = useState(false);
  const [isProvisioning, setIsProvisioning] = useState(false);
  const [provisionSuccess, setProvisionSuccess] = useState<string | null>(null);
  const [provisionError, setProvisionError] = useState<string | null>(null);

  // Class Join Codes & QR state
  const [inviteCodes, setInviteCodes] = useState<SchoolInviteCode[]>(() =>
    isGuestMode ? GUEST_SAMPLE_INVITE_CODES : [],
  );
  const [isLoadingInvites, setIsLoadingInvites] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteSuccess, setInviteSuccess] = useState<string | null>(null);
  const [inviteLabel, setInviteLabel] = useState('');
  const [inviteGradeLevel, setInviteGradeLevel] = useState('');
  const [inviteSection, setInviteSection] = useState('');
  const [inviteMaxUses, setInviteMaxUses] = useState<number>(45);
  const [inviteExpiry, setInviteExpiry] = useState<InviteExpiryPreset>('30d');
  const [isCreatingInvite, setIsCreatingInvite] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [copiedInviteKey, setCopiedInviteKey] = useState<string | null>(null);
  const [selectedInvitePass, setSelectedInvitePass] =
    useState<SchoolInviteCode | null>(() => {
      if (!initialOpenInviteId) return null;
      const source = isGuestMode ? GUEST_SAMPLE_INVITE_CODES : [];
      return source.find((c) => c.id === initialOpenInviteId) ?? null;
    });

  const effectiveSchoolId = isGuestMode
    ? GUEST_SAMPLE_SCHOOL.id
    : isPlatformSuperAdmin
      ? selectedSchoolId || school?.id || ''
      : school?.id || '';

  const effectiveSchool = schoolsList.find((s) => s.id === effectiveSchoolId) ?? school;
  const effectiveSchoolName = isGuestMode
    ? GUEST_SAMPLE_SCHOOL.name
    : effectiveSchool?.name ?? 'StandCore School';
  const effectiveSchoolCode = isGuestMode
    ? GUEST_SAMPLE_SCHOOL.school_code
    : effectiveSchool?.school_code ?? '';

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
    if (isGuestMode) {
      setListError(null);
      setProfilesList(GUEST_SAMPLE_DIRECTORY_PROFILES);
      return;
    }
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
  }, [isGuestMode, canMutateRealData, effectiveSchoolId]);

  const loadInviteCodes = useCallback(async () => {
    if (isGuestMode) {
      setInviteError(null);
      setInviteCodes(GUEST_SAMPLE_INVITE_CODES);
      return;
    }
    if (!canMutateRealData || !effectiveSchoolId) {
      setInviteCodes([]);
      return;
    }
    setIsLoadingInvites(true);
    setInviteError(null);
    const result = await listSchoolInviteCodes(effectiveSchoolId);
    setIsLoadingInvites(false);
    if (result.error) {
      setInviteError(result.error.message);
      return;
    }
    setInviteCodes(result.data);
  }, [isGuestMode, canMutateRealData, effectiveSchoolId]);

  useEffect(() => {
    void loadProfiles();
    void loadInviteCodes();
  }, [loadProfiles, loadInviteCodes]);

  const inviteMetrics = useMemo(() => {
    let activeCount = 0;
    let totalSeats = 0;
    let claimedSeats = 0;
    for (const item of inviteCodes) {
      const status = getInviteComputedStatus(item);
      if (status === 'active') activeCount += 1;
      if (status !== 'revoked' && status !== 'expired') {
        totalSeats += item.max_uses;
      }
      claimedSeats += item.used_count;
    }
    return {
      activeCount,
      totalSeats,
      claimedSeats,
      pendingSeats: Math.max(0, totalSeats - claimedSeats),
    };
  }, [inviteCodes]);

  const canViewUsersPage = hasUsersManagementAccess({
    activeRole,
    isPlatformSuperAdmin,
  });

  if (!canViewUsersPage) {
    return (
      <Card className="mx-auto max-w-xl space-y-2.5">
        <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
          <Lock className="h-4 w-4" aria-hidden="true" />
          <h2 className="text-sm font-semibold tracking-tight">Restricted</h2>
        </div>
        <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
          School user directory and account provisioning require an active
          principal, administrator, or super-admin profile.
        </p>
      </Card>
    );
  }

  const handleProvisionSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setProvisionError(null);
    setProvisionSuccess(null);

    if (!canMutateRealData || isGuestMode) {
      setProvisionError(
        isGuestMode
          ? GUEST_READONLY_NOTICE
          : 'Sign in as an active administrator to create accounts.',
      );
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
    if (!canMutateRealData || isGuestMode || !target.school_id || target.id === profile?.id) {
      return;
    }
    const result = await updateSchoolUserProfile(target.id, target.school_id, {
      account_status: nextStatus,
    });
    if (!result.error) {
      void loadProfiles();
    }
  };

  const handleCreateInvite = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setInviteError(null);
    setInviteSuccess(null);

    if (isGuestMode || !canMutateRealData || !user?.id || !effectiveSchoolId) {
      setInviteError(
        isGuestMode
          ? GUEST_READONLY_NOTICE
          : 'Sign in as an active administrator to generate class join codes.',
      );
      return;
    }

    setIsCreatingInvite(true);
    const result = await createSchoolInviteCode({
      schoolId: effectiveSchoolId,
      schoolCode: effectiveSchoolCode,
      label: inviteLabel,
      gradeLevel: inviteGradeLevel,
      section: inviteSection,
      maxUses: inviteMaxUses,
      expiryPreset: inviteExpiry,
      createdBy: user.id,
    });
    setIsCreatingInvite(false);

    if (result.error) {
      setInviteError(result.error.message);
      return;
    }

    setInviteCodes((prev) => [result.data, ...prev]);
    setInviteSuccess(`Generated join code ${result.data.code} for ${result.data.label}.`);
    setInviteLabel('');
    setInviteGradeLevel('');
    setInviteSection('');
    setInviteMaxUses(45);
    setSelectedInvitePass(result.data);
  };

  const handleRevokeInvite = async (invite: SchoolInviteCode) => {
    if (isGuestMode || !canMutateRealData || !effectiveSchoolId) return;
    setRevokingId(invite.id);
    setInviteError(null);
    const result = await revokeSchoolInviteCode(invite.id, effectiveSchoolId);
    setRevokingId(null);

    if (result.error) {
      setInviteError(result.error.message);
      return;
    }

    setInviteCodes((prev) =>
      prev.map((row) => (row.id === invite.id ? result.data : row)),
    );
  };

  const handleCopyInviteValue = async (key: string, value: string) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      }
      setCopiedInviteKey(key);
      setTimeout(() => setCopiedInviteKey(null), 1600);
    } catch {
      setCopiedInviteKey(key);
      setTimeout(() => setCopiedInviteKey(null), 1600);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
            {isPlatformSuperAdmin || activeRole === 'super_admin'
              ? 'Tenant Accounts'
              : 'User Management'}
          </h2>
          <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
            Manage school staff, student directory, and instant classroom join credentials.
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
            onClick={() => {
              void loadProfiles();
              void loadInviteCodes();
            }}
            isLoading={isLoadingList || isLoadingInvites}
            disabled={!canMutateRealData && !isGuestMode}
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            Refresh
          </Button>
        </div>
      </div>

      {isGuestMode && (
        <div className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-3.5 py-2 text-xs text-cyan-800 dark:text-cyan-300">
          Guest Preview &mdash; Sample classroom join passes &amp; school directory. {GUEST_READONLY_NOTICE}
        </div>
      )}

      <AnimatedTabs
        tabs={USER_TABS}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="User management tabs"
        tabBadges={{ 'Class Join Codes & QR': 'NEW' }}
      />

      <AnimatePresence mode="wait">
        <motion.div
          key={activeTab}
          variants={tabContentVariants}
          initial="initial"
          animate="animate"
          exit="exit"
        >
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
            <>
              <div className="divide-y divide-zinc-200 md:hidden dark:divide-[#27272A]">
                {profilesList.map((row) => (
                  <div key={row.id} className="space-y-2.5 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-medium text-zinc-900 dark:text-[#FAFAFA]">
                          {row.full_name || '—'}
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                          {row.school_user_id ?? '—'}
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        <Badge variant="neutral">{row.role}</Badge>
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
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-2 dark:border-[#27272A]/80">
                      <span className="min-w-0 break-all font-mono text-[11px] text-zinc-600 dark:text-[#A1A1AA]">
                        {row.email}
                      </span>

                      {!isGuestMode &&
                        row.id !== profile?.id &&
                        row.role !== 'super_admin' && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleStatusToggle(
                                row,
                                row.account_status === 'active' ? 'suspended' : 'active',
                              )
                            }
                            className="inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-md border border-zinc-200 bg-zinc-50 px-3 font-mono text-[11px] font-medium text-emerald-600 hover:text-emerald-500 dark:border-[#27272A] dark:bg-[#09090B] dark:text-emerald-400"
                          >
                            {row.account_status === 'active' ? 'Suspend' : 'Activate'}
                          </button>
                        )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden overflow-x-auto md:block">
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
                          {!isGuestMode &&
                            row.id !== profile?.id &&
                            row.role !== 'super_admin' && (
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
            </>
          )}
        </div>
      )}

      {activeTab === 'Class Join Codes & QR' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Creation Form */}
            <Card className="space-y-4 lg:col-span-7">
              <div className="flex items-start justify-between gap-2 border-b border-zinc-200 pb-3 dark:border-[#27272A]">
                <div>
                  <h3 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
                    Generate New Class Join Code
                  </h3>
                  <p className="text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                    Create a student-only invite code and scannable classroom QR pass in one click.
                  </p>
                </div>
                <QrCode className="h-4 w-4 shrink-0 text-cyan-500" aria-hidden="true" />
              </div>

              <form onSubmit={(e) => void handleCreateInvite(e)} className="space-y-3">
                <div className="space-y-1">
                  <label
                    htmlFor="invite-class-label"
                    className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                  >
                    Class / Label
                  </label>
                  <input
                    id="invite-class-label"
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    value={inviteLabel}
                    onChange={(e) => setInviteLabel(e.target.value)}
                    placeholder="Grade 8-B Computer Science"
                    className="h-9 w-full rounded-md border border-zinc-200 bg-white px-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-cyan-500 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label
                      htmlFor="invite-grade-level"
                      className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                    >
                      Grade Level
                    </label>
                    <input
                      id="invite-grade-level"
                      type="text"
                      value={inviteGradeLevel}
                      onChange={(e) => setInviteGradeLevel(e.target.value)}
                      placeholder="Grade 8"
                      className="h-9 w-full rounded-md border border-zinc-200 bg-white px-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-cyan-500 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="invite-section"
                      className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                    >
                      Section
                    </label>
                    <input
                      id="invite-section"
                      type="text"
                      value={inviteSection}
                      onChange={(e) => setInviteSection(e.target.value)}
                      placeholder="Section B"
                      className="h-9 w-full rounded-md border border-zinc-200 bg-white px-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-cyan-500 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label
                      htmlFor="invite-max-uses"
                      className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                    >
                      Max Uses (1–500)
                    </label>
                    <input
                      id="invite-max-uses"
                      type="number"
                      min={1}
                      max={500}
                      required
                      value={inviteMaxUses}
                      onChange={(e) =>
                        setInviteMaxUses(
                          Math.min(500, Math.max(1, Number(e.target.value) || 1)),
                        )
                      }
                      className="h-9 w-full rounded-md border border-zinc-200 bg-white px-3 font-mono text-xs text-zinc-900 focus:border-cyan-500 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="invite-expiry"
                      className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                    >
                      Expiration
                    </label>
                    <select
                      id="invite-expiry"
                      value={inviteExpiry}
                      onChange={(e) => setInviteExpiry(e.target.value as InviteExpiryPreset)}
                      className="h-9 w-full rounded-md border border-zinc-200 bg-white px-2.5 text-xs text-zinc-900 focus:border-cyan-500 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                    >
                      <option value="24h">24 Hours</option>
                      <option value="7d">7 Days</option>
                      <option value="30d">30 Days</option>
                    </select>
                  </div>
                </div>

                <AnimatePresence>
                  {inviteError && (
                    <motion.p
                      role="alert"
                      variants={feedbackVariants}
                      initial="hidden"
                      animate="visible"
                      exit="exit"
                      className="overflow-hidden rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                    >
                      {inviteError}
                    </motion.p>
                  )}
                  {inviteSuccess && (
                    <motion.p
                      role="status"
                      variants={feedbackVariants}
                      initial="hidden"
                      animate="visible"
                      exit="exit"
                      className="overflow-hidden rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
                    >
                      {inviteSuccess}
                    </motion.p>
                  )}
                </AnimatePresence>

                <Button
                  type="submit"
                  className="w-full bg-cyan-500 text-slate-950 hover:bg-cyan-400 dark:bg-cyan-400 dark:text-slate-950 dark:hover:bg-cyan-300"
                  isLoading={isCreatingInvite}
                  loadingText="Generating Pass…"
                  disabled={!canMutateRealData || isGuestMode}
                  title={isGuestMode ? GUEST_READONLY_NOTICE : undefined}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Generate Class Join Code
                </Button>
              </form>
            </Card>

            {/* Active Class Codes Overview */}
            <Card className="flex flex-col justify-between space-y-4 lg:col-span-5">
              <div className="border-b border-zinc-200 pb-3 dark:border-[#27272A]">
                <h3 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
                  Active Class Codes Overview
                </h3>
                <p className="text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                  Live seat allocation and student onboarding progress for {effectiveSchoolName}.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-zinc-200 bg-zinc-50/80 p-3 dark:border-[#27272A] dark:bg-[#09090B]">
                  <div className="text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                    Active Codes
                  </div>
                  <div className="mt-1 font-mono text-xl font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                    {inviteMetrics.activeCount}
                  </div>
                </div>
                <div className="rounded-lg border border-zinc-200 bg-zinc-50/80 p-3 dark:border-[#27272A] dark:bg-[#09090B]">
                  <div className="text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                    Total Allocated Seats
                  </div>
                  <div className="mt-1 font-mono text-xl font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                    {inviteMetrics.totalSeats}
                  </div>
                </div>
                <div className="rounded-lg border border-zinc-200 bg-zinc-50/80 p-3 dark:border-[#27272A] dark:bg-[#09090B]">
                  <div className="text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                    Claimed Seats
                  </div>
                  <div className="mt-1 font-mono text-xl font-semibold text-cyan-600 dark:text-cyan-400">
                    {inviteMetrics.claimedSeats}
                  </div>
                </div>
                <div className="rounded-lg border border-zinc-200 bg-zinc-50/80 p-3 dark:border-[#27272A] dark:bg-[#09090B]">
                  <div className="text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                    Pending Invites
                  </div>
                  <div className="mt-1 font-mono text-xl font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                    {inviteMetrics.pendingSeats}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 text-[11px] text-zinc-500 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#A1A1AA]">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-500" aria-hidden="true" />
                <span>
                  Codes strictly provision student accounts scoped to your school.
                </span>
              </div>
            </Card>
          </div>

          {/* Table of Join Codes */}
          <div className="overflow-hidden rounded-md border border-zinc-200 bg-white dark:border-[#27272A] dark:bg-[#111113]">
            <div className="border-b border-zinc-200 px-4 py-3 dark:border-[#27272A]">
              <h3 className="text-xs font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                Classroom Join Codes
              </h3>
            </div>

            {isPreviewActive ? (
              <div className="p-4">
                <EmptyModuleState
                  icon={QrCode}
                  title="Class join codes require authentication"
                  description="Sign in as an administrator to manage live join codes."
                  statusLabel="AUTH REQUIRED"
                />
              </div>
            ) : inviteCodes.length === 0 ? (
              <div className="p-4">
                <EmptyModuleState
                  icon={QrCode}
                  title="No class join codes yet"
                  description="Create a classroom invite code above to project or print a student QR pass."
                />
              </div>
            ) : (
              <>
                <div className="divide-y divide-zinc-200 md:hidden dark:divide-[#27272A]">
                  {inviteCodes.map((invite) => {
                    const status = getInviteComputedStatus(invite);
                    const pct = Math.min(
                      100,
                      Math.round((invite.used_count / Math.max(1, invite.max_uses)) * 100),
                    );
                    const gradeText =
                      [invite.grade_level, invite.section].filter(Boolean).join(' - ') ||
                      '—';
                    const joinUrl = buildInviteJoinUrl(invite.code);
                    return (
                      <div key={invite.id} className="space-y-3 p-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-zinc-900 dark:text-[#FAFAFA]">
                              {invite.label}
                            </div>
                            <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                              {gradeText} &middot; Expires {formatExpiryDate(invite.expires_at)}
                            </div>
                          </div>
                          <Badge
                            variant={
                              status === 'active'
                                ? 'emerald'
                                : status === 'full'
                                  ? 'amber'
                                  : status === 'revoked'
                                    ? 'rose'
                                    : 'neutral'
                            }
                          >
                            {status === 'active'
                              ? 'Active'
                              : status === 'full'
                                ? 'Full'
                                : status === 'revoked'
                                  ? 'Revoked'
                                  : 'Expired'}
                          </Badge>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyInviteValue(`code-${invite.id}`, invite.code)
                            }
                            className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded border border-zinc-200 bg-zinc-50 px-2.5 py-1 font-mono text-[11px] font-medium text-zinc-800 hover:border-cyan-500/40 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                            title="Copy code"
                          >
                            <span>{invite.code}</span>
                            {copiedInviteKey === `code-${invite.id}` ? (
                              <Check className="h-3 w-3 text-emerald-500" />
                            ) : (
                              <Copy className="h-3 w-3 text-zinc-400" />
                            )}
                          </button>

                          <div className="min-w-[140px] flex-1">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                                {invite.used_count} / {invite.max_uses} claimed
                              </span>
                              <span className="font-mono tabular-nums text-zinc-400">{pct}%</span>
                            </div>
                            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                              <div
                                className="h-full rounded-full bg-cyan-500 transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setSelectedInvitePass(invite)}
                          >
                            <QrCode className="h-3.5 w-3.5 text-cyan-500" aria-hidden="true" />
                            View QR Pass
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              void handleCopyInviteValue(`link-${invite.id}`, joinUrl)
                            }
                          >
                            {copiedInviteKey === `link-${invite.id}` ? (
                              <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                            ) : (
                              <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            {copiedInviteKey === `link-${invite.id}` ? 'Copied' : 'Copy Link'}
                          </Button>
                          {status === 'active' && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => void handleRevokeInvite(invite)}
                              isLoading={revokingId === invite.id}
                              disabled={!canMutateRealData || isGuestMode}
                              title={isGuestMode ? GUEST_READONLY_NOTICE : undefined}
                            >
                              <Ban className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                              Revoke
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-zinc-200 font-mono text-[11px] uppercase tracking-wider text-zinc-500 dark:border-[#27272A] dark:text-[#A1A1AA]">
                        <th className="px-4 py-2.5 font-medium">Class / Label</th>
                        <th className="px-4 py-2.5 font-medium">Code</th>
                        <th className="px-4 py-2.5 font-medium">Grade / Section</th>
                        <th className="px-4 py-2.5 font-medium">Usage</th>
                        <th className="px-4 py-2.5 font-medium">Status</th>
                        <th className="px-4 py-2.5 font-medium">Expiration</th>
                        <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200 dark:divide-[#27272A]">
                      {inviteCodes.map((invite) => {
                        const status = getInviteComputedStatus(invite);
                        const pct = Math.min(
                          100,
                          Math.round((invite.used_count / Math.max(1, invite.max_uses)) * 100),
                        );
                        const gradeText =
                          [invite.grade_level, invite.section].filter(Boolean).join(' - ') ||
                          '—';
                        const joinUrl = buildInviteJoinUrl(invite.code);
                        return (
                          <tr
                            key={invite.id}
                            className="transition-colors hover:bg-zinc-50 dark:hover:bg-[#18181B]/60"
                          >
                            <td className="px-4 py-3 font-medium text-zinc-900 dark:text-[#FAFAFA]">
                              {invite.label}
                            </td>
                            <td className="px-4 py-3">
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopyInviteValue(`code-${invite.id}`, invite.code)
                                }
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-zinc-200 bg-zinc-50 px-2 py-0.5 font-mono text-[11px] font-medium text-zinc-800 hover:border-cyan-500/40 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                                title="Copy code"
                              >
                                <span>{invite.code}</span>
                                {copiedInviteKey === `code-${invite.id}` ? (
                                  <Check className="h-3 w-3 text-emerald-500" />
                                ) : (
                                  <Copy className="h-3 w-3 text-zinc-400" />
                                )}
                              </button>
                            </td>
                            <td className="px-4 py-3 text-zinc-600 dark:text-[#A1A1AA]">
                              {gradeText}
                            </td>
                            <td className="min-w-[155px] px-4 py-3">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                                  {invite.used_count} / {invite.max_uses} claimed
                                </span>
                                <span className="font-mono tabular-nums text-zinc-400">{pct}%</span>
                              </div>
                              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                                <div
                                  className="h-full rounded-full bg-cyan-500 transition-all"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <Badge
                                variant={
                                  status === 'active'
                                    ? 'emerald'
                                    : status === 'full'
                                      ? 'amber'
                                      : status === 'revoked'
                                        ? 'rose'
                                        : 'neutral'
                                }
                              >
                                {status === 'active'
                                  ? 'Active'
                                  : status === 'full'
                                    ? 'Full'
                                    : status === 'revoked'
                                      ? 'Revoked'
                                      : 'Expired'}
                              </Badge>
                            </td>
                            <td className="px-4 py-3 font-mono text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                              {formatExpiryDate(invite.expires_at)}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => setSelectedInvitePass(invite)}
                                >
                                  <QrCode className="h-3 w-3 text-cyan-500" aria-hidden="true" />
                                  View QR Pass
                                </Button>
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  onClick={() =>
                                    void handleCopyInviteValue(`link-${invite.id}`, joinUrl)
                                  }
                                >
                                  {copiedInviteKey === `link-${invite.id}` ? (
                                    <Check className="h-3 w-3 text-emerald-500" aria-hidden="true" />
                                  ) : (
                                    <Link2 className="h-3 w-3" aria-hidden="true" />
                                  )}
                                  {copiedInviteKey === `link-${invite.id}` ? 'Copied' : 'Copy Link'}
                                </Button>
                                {status === 'active' && (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => void handleRevokeInvite(invite)}
                                    isLoading={revokingId === invite.id}
                                    disabled={!canMutateRealData || isGuestMode}
                                    title={isGuestMode ? GUEST_READONLY_NOTICE : undefined}
                                  >
                                    <Ban className="h-3 w-3 text-rose-400" aria-hidden="true" />
                                    Revoke
                                  </Button>
                                )}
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
              disabled={!canMutateRealData || isGuestMode}
              title={isGuestMode ? GUEST_READONLY_NOTICE : undefined}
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
        </motion.div>
      </AnimatePresence>

      <ClassroomJoinPassModal
        invite={selectedInvitePass}
        schoolName={effectiveSchoolName}
        isGuestMode={isGuestMode}
        onClose={() => setSelectedInvitePass(null)}
      />
    </div>
  );
}
