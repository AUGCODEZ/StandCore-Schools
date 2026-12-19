import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Building2, CheckCircle2, Shield, UserPlus, X } from 'lucide-react';
import {
  feedbackVariants,
  modalBackdropVariants,
  modalContentVariants,
} from '../../lib/motion';
import {
  createSchool,
  isEmailFormat,
  provisionSchoolLeader,
  updateSchool,
  validatePasswordStrength,
  type PlatformSchoolOverview,
  type SchoolStatus,
} from '../../services';
import type { Profile } from '../../types/database';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';

interface BaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  canMutateRealData: boolean;
}

interface OnboardSchoolModalProps extends BaseModalProps {
  onSuccess: () => void;
}

interface EditSchoolModalProps extends BaseModalProps {
  school: PlatformSchoolOverview | null;
  onSuccess: () => void;
}

interface ProvisionLeaderModalProps extends BaseModalProps {
  school: PlatformSchoolOverview | null;
  onProvisioned: (profile: Profile) => void;
}

const INPUT_CLASS =
  'h-9 w-full rounded-md border border-zinc-200 bg-white px-3 text-xs text-zinc-900 placeholder:text-zinc-400 transition-colors focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-zinc-600';

function toDateInputValue(isoString: string | null): string {
  if (!isoString) return '';
  return isoString.slice(0, 10);
}

function toIsoEndOfDay(dateStr: string): string | null {
  const trimmed = dateStr.trim();
  if (!trimmed) return null;
  return `${trimmed}T23:59:59.000Z`;
}

/**
 * Modal for onboarding a new multi-tenant school onto StandCore Schools.
 */
export function OnboardSchoolModal({
  isOpen,
  onClose,
  canMutateRealData,
  onSuccess,
}: OnboardSchoolModalProps) {
  const [name, setName] = useState('');
  const [schoolCode, setSchoolCode] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState('en');
  const [status, setStatus] = useState<SchoolStatus>('pilot');
  const [pilotEndsDate, setPilotEndsDate] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const resetAndClose = () => {
    setName('');
    setSchoolCode('');
    setPreferredLanguage('en');
    setStatus('pilot');
    setPilotEndsDate('');
    setErrorMessage(null);
    onClose();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    if (!canMutateRealData) {
      setErrorMessage('Sign in as a Platform Super Admin to onboard a school.');
      return;
    }

    setIsSubmitting(true);
    const result = await createSchool({
      name,
      schoolCode,
      preferredLanguage,
      status,
      pilotEndsAt: status === 'pilot' ? toIsoEndOfDay(pilotEndsDate) : null,
    });
    setIsSubmitting(false);

    if (result.error) {
      setErrorMessage(result.error.message);
      return;
    }

    onSuccess();
    resetAndClose();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="onboard-school-backdrop"
          variants={modalBackdropVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-[1px] sm:items-center sm:p-4"
          onClick={resetAndClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Onboard new school"
            variants={modalContentVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-2xl rounded-b-none border border-zinc-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-xl sm:max-h-[85dvh] sm:rounded-md sm:pb-0 dark:border-[#27272A] dark:bg-[#111113]"
          >
            <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-[#27272A]">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-emerald-500" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                  Onboard New School
                </h3>
              </div>
              <button
                type="button"
                onClick={resetAndClose}
                aria-label="Close modal"
                className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 sm:min-h-0 sm:min-w-0 dark:hover:bg-zinc-800 dark:hover:text-[#FAFAFA]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5 p-4">
              <div className="space-y-1">
                <label
                  htmlFor="onboard-school-name"
                  className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                >
                  School Name
                </label>
                <input
                  id="onboard-school-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Delhi Public International School"
                  className={INPUT_CLASS}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="onboard-school-code"
                    className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                  >
                    School Code
                  </label>
                  <input
                    id="onboard-school-code"
                    type="text"
                    required
                    value={schoolCode}
                    onChange={(e) => setSchoolCode(e.target.value.toUpperCase())}
                    placeholder="SCH-DPIS"
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="onboard-school-lang"
                    className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                  >
                    Preferred Language
                  </label>
                  <input
                    id="onboard-school-lang"
                    type="text"
                    required
                    value={preferredLanguage}
                    onChange={(e) => setPreferredLanguage(e.target.value)}
                    placeholder="en"
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="onboard-school-status"
                    className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                  >
                    Initial Status
                  </label>
                  <select
                    id="onboard-school-status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as SchoolStatus)}
                    className={INPUT_CLASS}
                  >
                    <option value="pilot">Pilot</option>
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </div>

                {status === 'pilot' && (
                  <div className="space-y-1">
                    <label
                      htmlFor="onboard-pilot-ends"
                      className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                    >
                      Pilot Ends At
                    </label>
                    <input
                      id="onboard-pilot-ends"
                      type="date"
                      value={pilotEndsDate}
                      onChange={(e) => setPilotEndsDate(e.target.value)}
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                )}
              </div>

              <AnimatePresence>
                {errorMessage && (
                  <motion.p
                    role="alert"
                    variants={feedbackVariants}
                    initial="hidden"
                    animate="visible"
                    exit="exit"
                    className="overflow-hidden rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                  >
                    {errorMessage}
                  </motion.p>
                )}
              </AnimatePresence>

              <div className="flex items-center justify-end gap-2 border-t border-zinc-200 pt-3 dark:border-[#27272A]">
                <Button type="button" variant="secondary" onClick={resetAndClose}>
                  Cancel
                </Button>
                <Button type="submit" isLoading={isSubmitting} loadingText="Creating…">
                  Create School
                </Button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Modal for editing an existing school's metadata, status, and pilot expiration.
 */
export function EditSchoolModal({
  isOpen,
  onClose,
  school,
  canMutateRealData,
  onSuccess,
}: EditSchoolModalProps) {
  const [name, setName] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState('en');
  const [status, setStatus] = useState<SchoolStatus>('active');
  const [pilotEndsDate, setPilotEndsDate] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (school) {
      setName(school.name);
      setPreferredLanguage(school.preferred_language);
      setStatus(school.status);
      setPilotEndsDate(toDateInputValue(school.pilot_ends_at));
      setErrorMessage(null);
    }
  }, [school]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!school) return;
    setErrorMessage(null);

    if (!canMutateRealData) {
      setErrorMessage('Sign in as a Platform Super Admin to update school metadata.');
      return;
    }

    setIsSubmitting(true);
    const result = await updateSchool(school.id, {
      name,
      preferredLanguage,
      status,
      pilotEndsAt: status === 'pilot' ? toIsoEndOfDay(pilotEndsDate) : null,
    });
    setIsSubmitting(false);

    if (result.error) {
      setErrorMessage(result.error.message);
      return;
    }

    onSuccess();
    onClose();
  };

  return (
    <AnimatePresence>
      {isOpen && school && (
        <motion.div
          key="edit-school-backdrop"
          variants={modalBackdropVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-[1px] sm:items-center sm:p-4"
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Edit school metadata"
            variants={modalContentVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-2xl rounded-b-none border border-zinc-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-xl sm:max-h-[85dvh] sm:rounded-md sm:pb-0 dark:border-[#27272A] dark:bg-[#111113]"
          >
            <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-[#27272A]">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                  Edit School Metadata
                </span>
                <Badge variant="neutral">{school.school_code}</Badge>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 sm:min-h-0 sm:min-w-0 dark:hover:bg-zinc-800 dark:hover:text-[#FAFAFA]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5 p-4">
              <div className="space-y-1">
                <label
                  htmlFor="edit-school-name"
                  className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                >
                  School Name
                </label>
                <input
                  id="edit-school-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="edit-school-lang"
                    className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                  >
                    Preferred Language
                  </label>
                  <input
                    id="edit-school-lang"
                    type="text"
                    required
                    value={preferredLanguage}
                    onChange={(e) => setPreferredLanguage(e.target.value)}
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="edit-school-status"
                    className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                  >
                    Lifecycle Status
                  </label>
                  <select
                    id="edit-school-status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as SchoolStatus)}
                    className={INPUT_CLASS}
                  >
                    <option value="pilot">Pilot</option>
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </div>
              </div>

              {status === 'pilot' && (
                <div className="space-y-1">
                  <label
                    htmlFor="edit-pilot-ends"
                    className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                  >
                    Pilot Ends At
                  </label>
                  <input
                    id="edit-pilot-ends"
                    type="date"
                    value={pilotEndsDate}
                    onChange={(e) => setPilotEndsDate(e.target.value)}
                    className={`${INPUT_CLASS} font-mono`}
                  />
                </div>
              )}

              <AnimatePresence>
                {errorMessage && (
                  <motion.p
                    role="alert"
                    variants={feedbackVariants}
                    initial="hidden"
                    animate="visible"
                    exit="exit"
                    className="overflow-hidden rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                  >
                    {errorMessage}
                  </motion.p>
                )}
              </AnimatePresence>

              <div className="flex items-center justify-end gap-2 border-t border-zinc-200 pt-3 dark:border-[#27272A]">
                <Button type="button" variant="secondary" onClick={onClose}>
                  Cancel
                </Button>
                <Button type="submit" isLoading={isSubmitting} loadingText="Saving…">
                  Save Changes
                </Button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Modal for a Platform Super Admin to provision the initial Principal or Administrator
 * of a target school tenant. Never sets is_super_admin = true.
 */
export function ProvisionSchoolLeaderModal({
  isOpen,
  onClose,
  school,
  canMutateRealData,
  onProvisioned,
}: ProvisionLeaderModalProps) {
  const [role, setRole] = useState<'principal' | 'administrator'>('principal');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [schoolUserId, setSchoolUserId] = useState('');
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [canAccessGrievances, setCanAccessGrievances] = useState(true);
  const [createdResult, setCreatedResult] = useState<Profile | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setRole('principal');
      setFullName('');
      setEmail('');
      setSchoolUserId('');
      setTemporaryPassword('');
      setCanAccessGrievances(true);
      setCreatedResult(null);
      setErrorMessage(null);
    }
  }, [isOpen, school?.id]);

  const handleRoleChange = (nextRole: 'principal' | 'administrator') => {
    setRole(nextRole);
    // Principals default to full grievance queue oversight enabled; administrators default to false.
    setCanAccessGrievances(nextRole === 'principal');
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!school) return;
    setErrorMessage(null);

    if (!canMutateRealData) {
      setErrorMessage('Sign in as a Platform Super Admin to provision school leaders.');
      return;
    }

    const trimmedName = fullName.trim();
    const normalizedEmail = email.trim().toLowerCase();

    if (trimmedName.length < 2) {
      setErrorMessage('Please enter the leader’s full name.');
      return;
    }
    if (!isEmailFormat(normalizedEmail)) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }

    const strengthErr = validatePasswordStrength(temporaryPassword);
    if (strengthErr) {
      setErrorMessage(strengthErr);
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await provisionSchoolLeader({
        fullName: trimmedName,
        email: normalizedEmail,
        temporaryPassword,
        role,
        schoolId: school.id,
        schoolUserId: schoolUserId.trim() || undefined,
        canAccessGrievances,
      });

      if (result.error) {
        setErrorMessage(result.error.message);
        return;
      }

      setCreatedResult(result.data);
      onProvisioned(result.data);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && school && (
        <motion.div
          key="provision-leader-backdrop"
          variants={modalBackdropVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-[1px] sm:items-center sm:p-4"
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Provision school leader"
            variants={modalContentVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-2xl rounded-b-none border border-zinc-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-xl sm:max-h-[85dvh] sm:rounded-md sm:pb-0 dark:border-[#27272A] dark:bg-[#111113]"
          >
            <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-[#27272A]">
              <div className="flex min-w-0 items-center gap-2">
                <UserPlus className="h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                    Provision School Leader
                  </h3>
                  <p className="truncate font-mono text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                    {school.name} ({school.school_code})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 sm:min-h-0 sm:min-w-0 dark:hover:bg-zinc-800 dark:hover:text-[#FAFAFA]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {createdResult ? (
              <motion.div
                variants={feedbackVariants}
                initial="hidden"
                animate="visible"
                className="space-y-4 p-4"
              >
                <div className="flex items-start gap-2.5 rounded-md border border-emerald-200 bg-emerald-50/70 p-3 text-xs dark:border-emerald-500/25 dark:bg-emerald-500/10">
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <div className="space-y-1">
                    <p className="font-medium text-zinc-900 dark:text-[#FAFAFA]">
                      Leadership account provisioned
                    </p>
                    <p className="text-zinc-600 dark:text-[#A1A1AA]">
                      <span className="font-medium">{createdResult.full_name}</span> (
                      <span className="font-mono">{createdResult.role}</span>) is active
                      with ID{' '}
                      <span className="font-mono font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                        {createdResult.school_user_id ?? 'N/A'}
                      </span>{' '}
                      and email{' '}
                      <span className="font-mono">{createdResult.email}</span>.
                    </p>
                  </div>
                </div>
                <div className="flex justify-end">
                  <Button type="button" onClick={onClose}>
                    Done
                  </Button>
                </div>
              </motion.div>
            ) : (
              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3 p-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="leader-role"
                      className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                    >
                      Leadership Role
                    </label>
                    <select
                      id="leader-role"
                      value={role}
                      onChange={(e) =>
                        handleRoleChange(e.target.value as 'principal' | 'administrator')
                      }
                      className={INPUT_CLASS}
                    >
                      <option value="principal">Principal</option>
                      <option value="administrator">Administrator</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="leader-user-id"
                      className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                    >
                      User ID (optional)
                    </label>
                    <input
                      id="leader-user-id"
                      type="text"
                      value={schoolUserId}
                      onChange={(e) => setSchoolUserId(e.target.value)}
                      placeholder={role === 'principal' ? 'Auto: PRI-XXXX' : 'Auto: ADM-XXXX'}
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="leader-full-name"
                    className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                  >
                    Full Name
                  </label>
                  <input
                    id="leader-full-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Dr. Meera Nair"
                    className={INPUT_CLASS}
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="leader-email"
                    className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                  >
                    Email
                  </label>
                  <input
                    id="leader-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="principal@school.edu"
                    className={INPUT_CLASS}
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="leader-temp-password"
                    className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                  >
                    Temporary Password (min 10 chars, Aa1…)
                  </label>
                  <input
                    id="leader-temp-password"
                    type="password"
                    required
                    minLength={10}
                    value={temporaryPassword}
                    onChange={(e) => setTemporaryPassword(e.target.value)}
                    placeholder="Initial password"
                    className={INPUT_CLASS}
                  />
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-600 dark:text-[#A1A1AA]">
                  <input
                    type="checkbox"
                    checked={canAccessGrievances}
                    onChange={(e) => setCanAccessGrievances(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-zinc-300 text-emerald-600"
                  />
                  <span>Grant school grievance queue access</span>
                </label>

                <div className="flex items-center gap-2 rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 text-[11px] text-zinc-500 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#A1A1AA]">
                  <Shield className="h-3.5 w-3.5 shrink-0 text-emerald-500" aria-hidden="true" />
                  <span>
                    Scoped strictly to <strong className="font-mono">{school.school_code}</strong>;{' '}
                    <code className="font-mono">is_super_admin</code> stays disabled.
                  </span>
                </div>

                <AnimatePresence>
                  {errorMessage && (
                    <motion.p
                      role="alert"
                      variants={feedbackVariants}
                      initial="hidden"
                      animate="visible"
                      exit="exit"
                      className="overflow-hidden rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                    >
                      {errorMessage}
                    </motion.p>
                  )}
                </AnimatePresence>

                <div className="flex items-center justify-end gap-2 border-t border-zinc-200 pt-3 dark:border-[#27272A]">
                  <Button type="button" variant="secondary" onClick={onClose}>
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    isLoading={isSubmitting}
                    loadingText="Provisioning…"
                  >
                    Provision Account
                  </Button>
                </div>
              </form>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
