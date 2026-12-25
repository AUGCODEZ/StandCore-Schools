import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Shield, User } from 'lucide-react';
import { ROLE_META } from '../config/navigation';
import { useAuth } from '../context/AuthContext';
import { useWorkspaceIdentity } from '../hooks/useWorkspaceIdentity';
import { feedbackVariants } from '../lib/motion';
import {
  getPushSubscriptionStatus,
  subscribeUserToPush,
  unsubscribeUserFromPush,
  type PushSubscriptionStatus,
} from '../lib/pushNotifications';
import {
  GUEST_READONLY_NOTICE,
  GUEST_SAMPLE_SCHOOL,
} from '../lib/guestDemoData';
import { updateOwnProfile } from '../services';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Switch } from '../components/ui/Switch';
import { ThemeToggle } from '../components/ui/ThemeToggle';

export function SettingsPage() {
  const {
    profile,
    school,
    activeAcademicYear,
    reloadProfile,
  } = useAuth();
  const {
    activeRole,
    isAuthenticated,
    isGuestMode,
    permissions,
  } = useWorkspaceIdentity();

  const [fullNameInput, setFullNameInput] = useState(profile?.full_name ?? '');
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isSaved, setIsSaved] = useState(false);

  const [emailAlertsEnabled, setEmailAlertsEnabled] = useState(true);
  const [grievanceUpdatesEnabled, setGrievanceUpdatesEnabled] = useState(true);
  const [pushStatus, setPushStatus] = useState<PushSubscriptionStatus>({
    supported: true,
    permission: 'default',
    isSubscribed: false,
    hasVapidKey: false,
    endpoint: null,
  });
  const [pushBusy, setPushBusy] = useState(false);
  const [pushFeedback, setPushFeedback] = useState<{
    tone: 'ok' | 'err';
    message: string;
  } | null>(null);

  useEffect(() => {
    setFullNameInput(profile?.full_name ?? '');
  }, [profile?.full_name]);

  useEffect(() => {
    let active = true;
    void getPushSubscriptionStatus().then((status) => {
      if (active) {
        setPushStatus(status);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const handleTogglePushAlerts = async (enable: boolean) => {
    if (!isAuthenticated || !profile?.id) return;
    setPushBusy(true);
    setPushFeedback(null);

    const result = enable
      ? await subscribeUserToPush(profile.id)
      : await unsubscribeUserFromPush(profile.id);

    const latest = await getPushSubscriptionStatus();
    setPushStatus(latest);
    setPushBusy(false);
    setPushFeedback({
      tone: result.ok ? 'ok' : 'err',
      message: result.message,
    });
  };

  const roleMeta = ROLE_META[activeRole];

  const handleProfileSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaveMessage(null);
    setSaveError(null);
    setIsSaved(false);

    if (!fullNameInput.trim()) {
      setSaveError('Display name cannot be blank.');
      return;
    }

    setIsSaving(true);
    const result = await updateOwnProfile({ full_name: fullNameInput });
    setIsSaving(false);

    if (result.error) {
      setSaveError(result.error.message);
      return;
    }

    setIsSaved(true);
    setSaveMessage('Display name saved.');
    await reloadProfile();
    globalThis.setTimeout(() => setIsSaved(false), 2000);
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
          Settings
        </h2>
        <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
          Display preferences, account profile, and role permissions.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          {/* Theme & Notifications */}
          <div className="overflow-hidden rounded-xl border border-zinc-200/85 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.03)] dark:border-white/[0.08] dark:bg-[#111113] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]">
            <div className="flex items-center justify-between border-b border-zinc-200/80 px-4 py-3 dark:border-white/[0.07]">
              <div>
                <h3 className="text-xs font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                  Appearance
                </h3>
                <p className="text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                  Light, dark, or system theme.
                </p>
              </div>
              <ThemeToggle />
            </div>

            <div className="divide-y divide-zinc-200 dark:divide-[#27272A]">
              <div className="px-4 py-3">
                <Switch
                  checked={emailAlertsEnabled}
                  onChange={setEmailAlertsEnabled}
                  label="Notice email digests"
                  description="Send daily summary for new school bulletins."
                />
              </div>
              <div className="px-4 py-3">
                <Switch
                  checked={grievanceUpdatesEnabled}
                  onChange={setGrievanceUpdatesEnabled}
                  label="Case status alerts"
                  description="Highlight updates inside notifications."
                />
              </div>
              <div className="space-y-1.5 px-4 py-3">
                <Switch
                  checked={pushStatus.isSubscribed}
                  onChange={(next) => void handleTogglePushAlerts(next)}
                  disabled={
                    pushBusy ||
                    !isAuthenticated ||
                    !pushStatus.supported ||
                    pushStatus.permission === 'denied'
                  }
                  label="Enable Push Alerts"
                  description={
                    !pushStatus.supported
                      ? 'Web Push is not supported in this browser.'
                      : pushStatus.permission === 'denied'
                        ? 'Blocked in browser site settings.'
                        : !isAuthenticated
                          ? 'Sign in with a school account to subscribe.'
                          : 'Receive background alerts when notices or updates arrive.'
                  }
                />
                {pushFeedback && (
                  <p
                    className={
                      pushFeedback.tone === 'ok'
                        ? 'text-[11px] text-emerald-600 dark:text-emerald-400'
                        : 'text-[11px] text-rose-600 dark:text-rose-400'
                    }
                  >
                    {pushFeedback.message}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Account Details */}
          <div className="overflow-hidden rounded-xl border border-zinc-200/85 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.03)] dark:border-white/[0.08] dark:bg-[#111113] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]">
            <div className="flex items-center justify-between border-b border-zinc-200/80 px-4 py-2.5 dark:border-white/[0.07]">
              <div className="flex items-center gap-2">
                <User className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                <h3 className="text-xs font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                  Account Information
                </h3>
              </div>
              {!isAuthenticated && (
                <Badge variant="neutral">Preview</Badge>
              )}
            </div>

            <dl className="divide-y divide-zinc-200 text-xs dark:divide-[#27272A]">
              <div className="flex items-center justify-between px-4 py-2">
                <dt className="text-zinc-500 dark:text-[#A1A1AA]">Email</dt>
                <dd className="font-mono text-zinc-900 dark:text-[#FAFAFA]">
                  {profile?.email || '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between px-4 py-2">
                <dt className="text-zinc-500 dark:text-[#A1A1AA]">School User ID</dt>
                <dd className="font-mono text-zinc-900 dark:text-[#FAFAFA]">
                  {profile?.school_user_id ?? '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between px-4 py-2">
                <dt className="text-zinc-500 dark:text-[#A1A1AA]">Role</dt>
                <dd className="font-mono text-zinc-900 dark:text-[#FAFAFA]">
                  {roleMeta.label}
                </dd>
              </div>
              <div className="flex items-center justify-between px-4 py-2">
                <dt className="text-zinc-500 dark:text-[#A1A1AA]">School</dt>
                <dd className="font-mono text-zinc-900 dark:text-[#FAFAFA]">
                  {isGuestMode
                    ? `${GUEST_SAMPLE_SCHOOL.name} (${GUEST_SAMPLE_SCHOOL.school_code})`
                    : school
                      ? `${school.name} (${school.school_code})`
                      : '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between px-4 py-2">
                <dt className="text-zinc-500 dark:text-[#A1A1AA]">Academic Year</dt>
                <dd className="font-mono text-zinc-900 dark:text-[#FAFAFA]">
                  {isGuestMode
                    ? GUEST_SAMPLE_SCHOOL.academic_year
                    : activeAcademicYear?.year_name ?? '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between px-4 py-2">
                <dt className="text-zinc-500 dark:text-[#A1A1AA]">Account Status</dt>
                <dd className="font-mono text-zinc-900 dark:text-[#FAFAFA]">
                  {isGuestMode
                    ? 'guest preview'
                    : profile?.account_status ?? 'preview'}
                </dd>
              </div>
            </dl>

            {isGuestMode && (
              <div className="border-t border-zinc-200 px-4 py-3 text-xs text-emerald-700 dark:border-[#27272A] dark:text-emerald-300">
                {GUEST_READONLY_NOTICE}
              </div>
            )}

            {isAuthenticated && (
              <form
                onSubmit={(e) => void handleProfileSave(e)}
                className="space-y-2.5 border-t border-zinc-200 p-4 dark:border-[#27272A]"
              >
                <label
                  htmlFor="settings-full-name"
                  className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                >
                  Display Name
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="settings-full-name"
                    type="text"
                    value={fullNameInput}
                    onChange={(e) => setFullNameInput(e.target.value)}
                    placeholder="Full name"
                    className="h-8 flex-1 rounded-md border border-zinc-200 bg-white px-3 text-xs text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
                  />
                  <Button
                    type="submit"
                    isLoading={isSaving}
                    loadingText="Saving…"
                    isSuccess={isSaved}
                    successText="Saved"
                  >
                    Save Name
                  </Button>
                </div>

                <AnimatePresence>
                  {saveMessage && (
                    <motion.p
                      variants={feedbackVariants}
                      initial="hidden"
                      animate="visible"
                      exit="exit"
                      className="overflow-hidden text-xs text-emerald-600 dark:text-emerald-400"
                    >
                      {saveMessage}
                    </motion.p>
                  )}
                  {saveError && (
                    <motion.p
                      variants={feedbackVariants}
                      initial="hidden"
                      animate="visible"
                      exit="exit"
                      className="overflow-hidden text-xs text-rose-600 dark:text-rose-400"
                    >
                      {saveError}
                    </motion.p>
                  )}
                </AnimatePresence>
              </form>
            )}
          </div>
        </div>

        {/* Role Scope */}
        <div className="space-y-4 lg:col-span-5">
          <div className="overflow-hidden rounded-xl border border-zinc-200/85 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.03)] dark:border-white/[0.08] dark:bg-[#111113] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]">
            <div className="flex items-center gap-2 border-b border-zinc-200/80 px-4 py-2.5 dark:border-white/[0.07]">
              <Shield className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
              <h3 className="text-xs font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                Role Permissions
              </h3>
            </div>
            <div className="space-y-2.5 p-4">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="neutral">{roleMeta.label}</Badge>
                {(activeRole === 'counsellor' ||
                  activeRole === 'administrator' ||
                  activeRole === 'principal') && (
                  <Badge
                    variant={permissions.canAccessGrievances ? 'emerald' : 'neutral'}
                  >
                    Support Queue:{' '}
                    {permissions.canAccessGrievances ? 'Enabled' : 'Restricted'}
                  </Badge>
                )}
              </div>
              <p className="text-xs leading-relaxed text-zinc-500 dark:text-[#A1A1AA]">
                {roleMeta.permissionSummary}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
