import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  Info,
  Lock,
  Mail,
  QrCode,
  ShieldCheck,
  User,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { IS_DEV_PREVIEW_ENABLED, useDevPreview } from '../../context/DevPreviewContext';
import { useGuestMode } from '../../context/GuestModeContext';
import { feedbackVariants } from '../../lib/motion';
import { getRememberSessionPreference } from '../../lib/supabase';
import {
  DEFAULT_DEMO_SCHOOL_CODE,
  isEmailFormat,
  normalizeInviteCodeInput,
  normalizeSchoolCodeInput,
  previewSchoolInviteCode,
  trackLoginCompleted,
  trackSignupCompleted,
  validatePasswordStrength,
  validateSchoolCodeFormat,
} from '../../services';
import type { SchoolInvitePreview } from '../../types/database';
import { AuthLayout } from '../../components/auth/AuthLayout';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';

interface SignInPageProps {
  onNavigateForgotPassword: () => void;
  initialMode?: AuthTabMode;
  initialRegisterTrack?: RegisterTrackMode;
  initialInviteCode?: string;
  initialInvitePreview?: SchoolInvitePreview | null;
  initialUseSchoolId?: boolean;
}

type AuthTabMode = 'signin' | 'signup';
type RegisterTrackMode = 'student' | 'school';

interface SignUpConfirmationState {
  email: string;
  schoolCodeUsed: string;
  inviteLabel?: string | null;
}

function getInitialUrlInviteCode(): string {
  if (typeof window === 'undefined') return '';
  const raw = new URLSearchParams(window.location.search).get('invite');
  return raw ? normalizeInviteCodeInput(raw) : '';
}

export function SignInPage({
  onNavigateForgotPassword,
  initialMode = 'signin',
  initialRegisterTrack = 'student',
  initialInviteCode,
  initialInvitePreview = null,
  initialUseSchoolId = false,
}: SignInPageProps) {
  const {
    signIn,
    signUp,
    registerSchoolWorkspace,
    sessionExpired,
    clearSessionExpired,
  } = useAuth();
  const { enterPreview } = useDevPreview();
  const { enterGuestMode } = useGuestMode();

  const urlInviteCode = initialInviteCode
    ? normalizeInviteCodeInput(initialInviteCode)
    : getInitialUrlInviteCode();
  const hasLockedUrlInvite = urlInviteCode.length > 0;

  const [mode, setMode] = useState<AuthTabMode>(() =>
    hasLockedUrlInvite ? 'signup' : initialMode,
  );
  const [registerTrack, setRegisterTrack] = useState<RegisterTrackMode>(() =>
    hasLockedUrlInvite ? 'student' : initialRegisterTrack,
  );

  // Sign In state (progressive disclosure: clean Email + Password by default)
  const [useSchoolIdLogin, setUseSchoolIdLogin] = useState(initialUseSchoolId);
  const [schoolCode, setSchoolCode] = useState('');
  const [userIdentifier, setUserIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberSession, setRememberSession] = useState<boolean>(
    getRememberSessionPreference,
  );

  // Sign Up state (self-registration is restricted strictly to students)
  const [fullName, setFullName] = useState('');
  const [signUpEmail, setSignUpEmail] = useState('');
  const [signUpPassword, setSignUpPassword] = useState('');
  const [showSignUpPassword, setShowSignUpPassword] = useState(false);
  const [signUpSchoolCode, setSignUpSchoolCode] = useState('');
  const [inviteCodeInput, setInviteCodeInput] = useState(urlInviteCode);
  const [invitePreview, setInvitePreview] = useState<SchoolInvitePreview | null>(
    initialInvitePreview,
  );
  const [inviteLookupError, setInviteLookupError] = useState<string | null>(null);
  const [isVerifyingInvite, setIsVerifyingInvite] = useState(false);
  const [signUpConfirmation, setSignUpConfirmation] =
    useState<SignUpConfirmationState | null>(null);

  // Register a School state (Principal Workspace Onboarding)
  const [newSchoolName, setNewSchoolName] = useState('');
  const [newSchoolCode, setNewSchoolCode] = useState('');
  const [principalName, setPrincipalName] = useState('');
  const [principalEmail, setPrincipalEmail] = useState('');
  const [principalPassword, setPrincipalPassword] = useState('');
  const [showPrincipalPassword, setShowPrincipalPassword] = useState(false);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const resolveInvitePreview = useCallback(async (rawCode: string) => {
    const normalized = normalizeInviteCodeInput(rawCode);
    if (!normalized) {
      setInvitePreview(null);
      setInviteLookupError(null);
      return null;
    }
    setIsVerifyingInvite(true);
    setInviteLookupError(null);
    const res = await previewSchoolInviteCode(normalized);
    setIsVerifyingInvite(false);
    if (res.error) {
      setInvitePreview(null);
      setInviteLookupError(res.error.message);
      return null;
    }
    setInvitePreview(res.data);
    setInviteLookupError(null);
    return res.data;
  }, []);

  useEffect(() => {
    if (urlInviteCode && !initialInvitePreview) {
      void resolveInvitePreview(urlInviteCode);
    }
  }, [urlInviteCode, initialInvitePreview, resolveInvitePreview]);

  const trimmedIdentifier = userIdentifier.trim();
  const identifierNeedsSchoolCode =
    trimmedIdentifier.length > 0 && !isEmailFormat(trimmedIdentifier);
  const showSchoolIdFields = useSchoolIdLogin || identifierNeedsSchoolCode;

  const switchMode = (nextMode: AuthTabMode) => {
    setMode(nextMode);
    setErrorMessage(null);
    setSignUpConfirmation(null);
  };

  const switchRegisterTrack = (nextTrack: RegisterTrackMode) => {
    setRegisterTrack(nextTrack);
    setErrorMessage(null);
    setSignUpConfirmation(null);
  };

  const handleSchoolRegisterSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    clearSessionExpired();

    const trimmedSchoolName = newSchoolName.trim();
    const normalizedSchoolCode = normalizeSchoolCodeInput(newSchoolCode);
    const trimmedPrincipalName = principalName.trim();
    const normalizedEmail = principalEmail.trim().toLowerCase();

    if (trimmedSchoolName.length < 2) {
      setErrorMessage('Enter your school name.');
      return;
    }

    const codeError = validateSchoolCodeFormat(normalizedSchoolCode);
    if (codeError) {
      setErrorMessage(codeError);
      return;
    }

    if (trimmedPrincipalName.length < 2) {
      setErrorMessage('Enter the principal full name.');
      return;
    }

    if (!isEmailFormat(normalizedEmail)) {
      setErrorMessage('Enter a valid work email address.');
      return;
    }

    const strengthError = validatePasswordStrength(principalPassword);
    if (strengthError) {
      setErrorMessage(strengthError);
      return;
    }

    setIsSubmitting(true);
    const { error } = await registerSchoolWorkspace({
      schoolName: trimmedSchoolName,
      schoolCode: normalizedSchoolCode,
      fullName: trimmedPrincipalName,
      email: normalizedEmail,
      password: principalPassword,
      rememberSession,
    });
    setIsSubmitting(false);

    if (error) {
      setErrorMessage(error);
      return;
    }

    void trackSignupCompleted('/register');
  };

  const handleSignInSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    clearSessionExpired();

    if (!trimmedIdentifier) {
      setErrorMessage('Enter your email or school user ID.');
      return;
    }
    if (!isEmailFormat(trimmedIdentifier) && !schoolCode.trim()) {
      setErrorMessage(
        'School ID is required when signing in with a User ID (such as STU-001).',
      );
      return;
    }
    if (!password) {
      setErrorMessage('Enter your password.');
      return;
    }

    setIsSubmitting(true);
    const { error } = await signIn({
      schoolCode,
      userIdentifier,
      password,
      rememberSession,
    });
    setIsSubmitting(false);

    if (error) {
      setErrorMessage(error);
      return;
    }

    void trackLoginCompleted('/login');
  };

  const handleSignUpSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setSignUpConfirmation(null);
    clearSessionExpired();

    const trimmedName = fullName.trim();
    const normalizedEmail = signUpEmail.trim().toLowerCase();

    if (trimmedName.length < 2) {
      setErrorMessage('Enter your full name.');
      return;
    }
    if (!isEmailFormat(normalizedEmail)) {
      setErrorMessage('Enter a valid email address.');
      return;
    }

    const strengthError = validatePasswordStrength(signUpPassword);
    if (strengthError) {
      setErrorMessage(strengthError);
      return;
    }

    setIsSubmitting(true);
    const normalizedInvite = normalizeInviteCodeInput(inviteCodeInput);
    const result = await signUp({
      fullName: trimmedName,
      email: normalizedEmail,
      password: signUpPassword,
      role: 'student',
      schoolCode: signUpSchoolCode,
      inviteCode: normalizedInvite || undefined,
      rememberSession,
    });
    setIsSubmitting(false);

    if (result.error) {
      setErrorMessage(result.error);
      return;
    }

    void trackSignupCompleted('/register');

    if (result.needsEmailConfirmation) {
      setSignUpConfirmation({
        email: normalizedEmail,
        schoolCodeUsed: result.schoolCodeUsed ?? DEFAULT_DEMO_SCHOOL_CODE,
        inviteLabel: result.invitePreview?.label ?? invitePreview?.label ?? null,
      });
    }
  };

  const inviteGradeSection = invitePreview
    ? [invitePreview.grade_level, invitePreview.section].filter(Boolean).join(' - ')
    : '';

  return (
    <AuthLayout
      title={
        mode === 'signin'
          ? 'Welcome back'
          : registerTrack === 'school'
            ? 'Register a School'
            : invitePreview
              ? 'Create Your Student Account'
              : 'Student registration'
      }
      subtitle={
        mode === 'signin'
          ? showSchoolIdFields
            ? 'Enter your school code and school-issued User ID.'
            : 'Sign in with your school email address.'
          : registerTrack === 'school'
            ? 'Set up a dedicated workspace and principal account for your school.'
            : invitePreview
              ? `Join ${invitePreview.label} workspace at ${invitePreview.school_name}.`
              : 'Create a student account to join your school campus.'
      }
    >
      <div className="space-y-4">
        {/* Auth Mode Switcher */}
        <div
          role="tablist"
          aria-label="Authentication mode"
          className="grid grid-cols-2 rounded-md border border-zinc-200 bg-zinc-100 p-0.5 dark:border-[#27272A] dark:bg-[#09090B]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signin'}
            onClick={() => switchMode('signin')}
            className={`cursor-pointer rounded-[5px] py-1.5 text-xs font-medium transition-colors ${
              mode === 'signin'
                ? 'bg-white text-zinc-900 shadow-xs dark:bg-[#18181B] dark:text-[#FAFAFA]'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            onClick={() => switchMode('signup')}
            className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[5px] py-1.5 text-xs font-medium transition-colors ${
              mode === 'signup'
                ? 'bg-white text-zinc-900 shadow-xs dark:bg-[#18181B] dark:text-[#FAFAFA]'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]'
            }`}
          >
            <UserPlus className="h-3 w-3" aria-hidden="true" />
            <span>Sign Up</span>
          </button>
        </div>

        <AnimatePresence>
          {sessionExpired && mode === 'signin' && (
            <motion.div
              role="status"
              variants={feedbackVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="flex items-start gap-2 overflow-hidden rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Session expired. Sign in again to continue.</span>
            </motion.div>
          )}
        </AnimatePresence>

        {mode === 'signin' ? (
          <form
            onSubmit={(e) => void handleSignInSubmit(e)}
            className="space-y-3.5"
            noValidate
          >
            {showSchoolIdFields && (
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="signin-school-id"
                    className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                  >
                    School ID
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setUseSchoolIdLogin(false);
                      setSchoolCode('');
                      if (identifierNeedsSchoolCode) {
                        setUserIdentifier('');
                      }
                    }}
                    className="cursor-pointer text-[11px] font-medium text-emerald-600 transition-colors hover:text-emerald-500 dark:text-emerald-400"
                  >
                    Use email instead
                  </button>
                </div>
                <div className="relative">
                  <Building2
                    className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                    aria-hidden="true"
                  />
                  <input
                    id="signin-school-id"
                    type="text"
                    autoComplete="organization"
                    required={identifierNeedsSchoolCode || useSchoolIdLogin}
                    value={schoolCode}
                    onChange={(e) => setSchoolCode(e.target.value)}
                    placeholder="e.g. SCH-SPS"
                    className="h-9 w-full rounded-lg border border-zinc-200/90 bg-white pr-3 pl-8 font-mono text-xs text-zinc-900 placeholder:font-sans placeholder:text-zinc-400 transition-colors focus:border-emerald-500/70 focus:outline-none focus:ring-2 focus:ring-emerald-500/15 dark:border-white/[0.09] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-emerald-500/60"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="signin-user-id"
                  className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                >
                  {showSchoolIdFields ? 'User ID' : 'Email'}
                </label>
                {!showSchoolIdFields && (
                  <button
                    type="button"
                    onClick={() => setUseSchoolIdLogin(true)}
                    className="cursor-pointer text-[11px] font-medium text-zinc-500 transition-colors hover:text-zinc-900 dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
                  >
                    Sign in with School ID instead
                  </button>
                )}
              </div>
              <div className="relative">
                {showSchoolIdFields ? (
                  <User
                    className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                    aria-hidden="true"
                  />
                ) : (
                  <Mail
                    className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                    aria-hidden="true"
                  />
                )}
                <input
                  id="signin-user-id"
                  type={showSchoolIdFields ? 'text' : 'email'}
                  required
                  autoComplete={showSchoolIdFields ? 'username' : 'email'}
                  value={userIdentifier}
                  onChange={(e) => setUserIdentifier(e.target.value)}
                  placeholder={showSchoolIdFields ? 'STU-001' : 'you@school.edu'}
                  className="h-9 w-full rounded-lg border border-zinc-200/90 bg-white pr-3 pl-8 text-xs text-zinc-900 placeholder:text-zinc-400 transition-colors focus:border-emerald-500/70 focus:outline-none focus:ring-2 focus:ring-emerald-500/15 dark:border-white/[0.09] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-emerald-500/60"
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="signin-password"
                  className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                >
                  Password
                </label>
                <button
                  type="button"
                  onClick={onNavigateForgotPassword}
                  className="cursor-pointer text-xs text-zinc-500 transition-colors hover:text-zinc-900 dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                  aria-hidden="true"
                />
                <input
                  id="signin-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="h-9 w-full rounded-md border border-zinc-200 bg-white pr-9 pl-8 text-xs text-zinc-900 placeholder:text-zinc-400 transition-colors focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-zinc-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded p-1 text-zinc-400 transition-colors hover:text-zinc-700 dark:hover:text-[#FAFAFA]"
                >
                  {showPassword ? (
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between pt-0.5">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-600 dark:text-[#A1A1AA]">
                <input
                  type="checkbox"
                  checked={rememberSession}
                  onChange={(e) => setRememberSession(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-zinc-300 text-emerald-600 focus:ring-emerald-500 dark:border-[#27272A] dark:bg-[#09090B]"
                />
                <span>Remember this session</span>
              </label>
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

            <Button
              type="submit"
              size="lg"
              className="w-full"
              isLoading={isSubmitting}
              loadingText="Signing in…"
            >
              Sign In
            </Button>
          </form>
        ) : signUpConfirmation ? (
          <div className="space-y-3.5">
            <div className="flex items-start gap-2.5 rounded-md border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs dark:border-emerald-500/25 dark:bg-emerald-500/10">
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <p className="font-medium text-zinc-900 dark:text-[#FAFAFA]">
                  Account registered
                </p>
                <p className="leading-relaxed text-zinc-600 dark:text-[#A1A1AA]">
                  We sent a confirmation link to{' '}
                  <span className="font-mono font-medium text-zinc-900 dark:text-[#FAFAFA]">
                    {signUpConfirmation.email}
                  </span>
                  . Confirm your email to sign in as a student at{' '}
                  <span className="font-mono font-medium">
                    {signUpConfirmation.schoolCodeUsed}
                  </span>
                  {signUpConfirmation.inviteLabel
                    ? ` (${signUpConfirmation.inviteLabel})`
                    : ''}
                  .
                </p>
              </div>
            </div>

            <Button
              type="button"
              variant="secondary"
              className="w-full"
              onClick={() => {
                setUserIdentifier(signUpConfirmation.email);
                setPassword('');
                switchMode('signin');
              }}
            >
              Go to Sign In
            </Button>
          </div>
        ) : (
          <div className="space-y-3.5">
            {!hasLockedUrlInvite && (
              <div
                role="tablist"
                aria-label="Registration type"
                className="grid grid-cols-2 gap-1 rounded-md border border-zinc-200 bg-zinc-50 p-0.5 dark:border-[#27272A] dark:bg-[#09090B]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={registerTrack === 'student'}
                  onClick={() => switchRegisterTrack('student')}
                  className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[5px] py-1.5 text-xs font-medium transition-colors ${
                    registerTrack === 'student'
                      ? 'border border-cyan-500/35 bg-cyan-500/10 text-cyan-700 dark:border-cyan-400/35 dark:bg-cyan-400/10 dark:text-cyan-300'
                      : 'text-zinc-500 hover:text-zinc-900 dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]'
                  }`}
                >
                  <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Join as Student</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={registerTrack === 'school'}
                  onClick={() => switchRegisterTrack('school')}
                  className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[5px] py-1.5 text-xs font-medium transition-colors ${
                    registerTrack === 'school'
                      ? 'border border-cyan-500/35 bg-cyan-500/10 text-cyan-700 dark:border-cyan-400/35 dark:bg-cyan-400/10 dark:text-cyan-300'
                      : 'text-zinc-500 hover:text-zinc-900 dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]'
                  }`}
                >
                  <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Register a School</span>
                </button>
              </div>
            )}

            {registerTrack === 'school' && !hasLockedUrlInvite ? (
              <form
                onSubmit={(e) => void handleSchoolRegisterSubmit(e)}
                className="space-y-3"
                noValidate
              >
                <div className="space-y-1">
                  <label
                    htmlFor="register-school-name"
                    className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                  >
                    School Name
                  </label>
                  <div className="relative">
                    <Building2
                      className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                      aria-hidden="true"
                    />
                    <input
                      id="register-school-name"
                      type="text"
                      required
                      value={newSchoolName}
                      onChange={(e) => setNewSchoolName(e.target.value)}
                      placeholder="Silverline Prestige School"
                      className="h-9 w-full rounded-md border border-zinc-200 bg-white pr-3 pl-8 text-xs text-zinc-900 placeholder:text-zinc-400 transition-colors focus:border-cyan-500 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="register-school-code"
                      className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                    >
                      School Code
                    </label>
                    <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                      4–16 chars (e.g. SCH-SPS)
                    </span>
                  </div>
                  <div className="relative">
                    <ShieldCheck
                      className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                      aria-hidden="true"
                    />
                    <input
                      id="register-school-code"
                      type="text"
                      required
                      value={newSchoolCode}
                      onChange={(e) =>
                        setNewSchoolCode(
                          e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 16),
                        )
                      }
                      placeholder="SCH-SPS"
                      className="h-9 w-full rounded-md border border-zinc-200 bg-white pr-3 pl-8 font-mono text-xs text-zinc-900 placeholder:font-sans placeholder:text-zinc-400 transition-colors focus:border-cyan-500 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="register-principal-name"
                    className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                  >
                    Principal Full Name
                  </label>
                  <div className="relative">
                    <User
                      className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                      aria-hidden="true"
                    />
                    <input
                      id="register-principal-name"
                      type="text"
                      required
                      autoComplete="name"
                      value={principalName}
                      onChange={(e) => setPrincipalName(e.target.value)}
                      placeholder="Dr. Ananya Rao"
                      className="h-9 w-full rounded-md border border-zinc-200 bg-white pr-3 pl-8 text-xs text-zinc-900 placeholder:text-zinc-400 transition-colors focus:border-cyan-500 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="register-principal-email"
                    className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                  >
                    Work Email
                  </label>
                  <div className="relative">
                    <Mail
                      className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                      aria-hidden="true"
                    />
                    <input
                      id="register-principal-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={principalEmail}
                      onChange={(e) => setPrincipalEmail(e.target.value)}
                      placeholder="principal@silverline.edu"
                      className="h-9 w-full rounded-md border border-zinc-200 bg-white pr-3 pl-8 text-xs text-zinc-900 placeholder:text-zinc-400 transition-colors focus:border-cyan-500 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="register-principal-password"
                    className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <Lock
                      className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                      aria-hidden="true"
                    />
                    <input
                      id="register-principal-password"
                      type={showPrincipalPassword ? 'text' : 'password'}
                      required
                      autoComplete="new-password"
                      value={principalPassword}
                      onChange={(e) => setPrincipalPassword(e.target.value)}
                      placeholder="Min. 10 chars (Aa1…)"
                      className="h-9 w-full rounded-md border border-zinc-200 bg-white pr-9 pl-8 text-xs text-zinc-900 placeholder:text-zinc-400 transition-colors focus:border-cyan-500 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPrincipalPassword((prev) => !prev)}
                      aria-label={showPrincipalPassword ? 'Hide password' : 'Show password'}
                      className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded p-1 text-zinc-400 transition-colors hover:text-zinc-700 dark:hover:text-[#FAFAFA]"
                    >
                      {showPrincipalPassword ? (
                        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex items-start gap-2 rounded-lg border border-zinc-200/85 bg-zinc-50 px-3 py-2 text-[11px] text-zinc-500 dark:border-white/[0.08] dark:bg-[#09090B] dark:text-[#A1A1AA]">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" aria-hidden="true" />
                  <span>
                    Sets up your school workspace and creates your Principal account (PRI-1001).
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
                      className="overflow-hidden rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                    >
                      {errorMessage}
                    </motion.p>
                  )}
                </AnimatePresence>

                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  isLoading={isSubmitting}
                  loadingText="Creating School Workspace…"
                >
                  Create School Workspace
                </Button>
              </form>
            ) : (
              <form
                onSubmit={(e) => void handleSignUpSubmit(e)}
                className="space-y-3"
                noValidate
              >
            {invitePreview && (
              <div className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3.5 py-2.5 shadow-[0_0_18px_rgba(34,211,238,0.12)]">
                <div className="flex items-start gap-2.5">
                  <span className="mt-0.5 shrink-0 rounded-full border border-cyan-400/40 bg-cyan-500/20 px-2 py-0.5 text-[10px] font-semibold text-cyan-700 dark:text-cyan-300">
                    Class Join Code
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                      {invitePreview.code} &middot; {invitePreview.school_name}
                      {inviteGradeSection ? ` (${inviteGradeSection})` : ''}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 text-[11px] text-zinc-600 dark:text-zinc-400">
                      <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-500" aria-hidden="true" />
                      <span>Verified Classroom Code &mdash; {invitePreview.label}</span>
                    </p>
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-1">
              <label
                htmlFor="signup-full-name"
                className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
              >
                Full Name
              </label>
              <div className="relative">
                <User
                  className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                  aria-hidden="true"
                />
                <input
                  id="signup-full-name"
                  type="text"
                  required
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Aarav Sharma"
                  className="h-9 w-full rounded-md border border-zinc-200 bg-white pr-3 pl-8 text-xs text-zinc-900 placeholder:text-zinc-400 transition-colors focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-zinc-600"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="signup-email"
                className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
              >
                Email
              </label>
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                  aria-hidden="true"
                />
                <input
                  id="signup-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={signUpEmail}
                  onChange={(e) => setSignUpEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="h-9 w-full rounded-md border border-zinc-200 bg-white pr-3 pl-8 text-xs text-zinc-900 placeholder:text-zinc-400 transition-colors focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-zinc-600"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="signup-password"
                className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
              >
                Password
              </label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                  aria-hidden="true"
                />
                <input
                  id="signup-password"
                  type={showSignUpPassword ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  value={signUpPassword}
                  onChange={(e) => setSignUpPassword(e.target.value)}
                  placeholder="Min. 10 chars (Aa1…)"
                  className="h-9 w-full rounded-md border border-zinc-200 bg-white pr-9 pl-8 text-xs text-zinc-900 placeholder:text-zinc-400 transition-colors focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-zinc-600"
                />
                <button
                  type="button"
                  onClick={() => setShowSignUpPassword((prev) => !prev)}
                  aria-label={showSignUpPassword ? 'Hide password' : 'Show password'}
                  className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded p-1 text-zinc-400 transition-colors hover:text-zinc-700 dark:hover:text-[#FAFAFA]"
                >
                  {showSignUpPassword ? (
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="signup-invite-code"
                  className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                >
                  {hasLockedUrlInvite
                    ? 'Class Join Code (Auto-filled)'
                    : 'Have a Class Join Code?'}
                </label>
                {!hasLockedUrlInvite && (
                  <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                    {isVerifyingInvite ? 'Checking…' : 'Optional'}
                  </span>
                )}
              </div>
              <div className="flex gap-1.5">
                <div className="relative flex-1">
                  {hasLockedUrlInvite ? (
                    <Lock
                      className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-cyan-500"
                      aria-hidden="true"
                    />
                  ) : (
                    <QrCode
                      className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                      aria-hidden="true"
                    />
                  )}
                  <input
                    id="signup-invite-code"
                    type="text"
                    readOnly={hasLockedUrlInvite}
                    value={inviteCodeInput}
                    onChange={(e) => {
                      const next = normalizeInviteCodeInput(e.target.value);
                      setInviteCodeInput(next);
                      if (!next) {
                        setInvitePreview(null);
                        setInviteLookupError(null);
                      }
                    }}
                    onBlur={() => {
                      if (!hasLockedUrlInvite && inviteCodeInput.trim().length >= 8) {
                        void resolveInvitePreview(inviteCodeInput);
                      }
                    }}
                    placeholder="e.g. SPS-8B49"
                    className={`h-9 w-full rounded-md border pr-3 pl-8 font-mono text-xs transition-colors focus:outline-none ${
                      hasLockedUrlInvite
                        ? 'cursor-not-allowed border-cyan-500/35 bg-cyan-500/5 text-zinc-800 dark:border-cyan-500/30 dark:bg-cyan-500/5 dark:text-[#FAFAFA]'
                        : 'border-zinc-200 bg-white text-zinc-900 placeholder:font-sans placeholder:text-zinc-400 focus:border-zinc-400 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-zinc-600'
                    }`}
                  />
                </div>
                {!hasLockedUrlInvite && inviteCodeInput.trim().length >= 8 && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => void resolveInvitePreview(inviteCodeInput)}
                    isLoading={isVerifyingInvite}
                  >
                    Apply
                  </Button>
                )}
              </div>
              {inviteLookupError && (
                <p className="text-[11px] text-rose-600 dark:text-rose-400">
                  {inviteLookupError}
                </p>
              )}
            </div>

            {!invitePreview && !hasLockedUrlInvite && (
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="signup-school-code"
                    className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                  >
                    School Code
                  </label>
                  <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                    Optional
                  </span>
                </div>
                <div className="relative">
                  <Building2
                    className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                    aria-hidden="true"
                  />
                  <input
                    id="signup-school-code"
                    type="text"
                    autoComplete="organization"
                    value={signUpSchoolCode}
                    onChange={(e) => setSignUpSchoolCode(e.target.value)}
                    placeholder={`${DEFAULT_DEMO_SCHOOL_CODE} (leave blank for demo school)`}
                    className="h-9 w-full rounded-md border border-zinc-200 bg-white pr-3 pl-8 font-mono text-xs text-zinc-900 placeholder:font-sans placeholder:text-zinc-400 transition-colors focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-zinc-600"
                  />
                </div>
              </div>
            )}

            <div className="flex items-start gap-2 rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 text-[11px] text-zinc-500 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#A1A1AA]">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
              <span>
                Student self-registration only. Teacher and staff accounts are
                provisioned by the school Principal or Administrator.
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

            <Button
              type="submit"
              size="lg"
              className="w-full"
              isLoading={isSubmitting}
              loadingText="Creating student account…"
            >
              Create Student Account
            </Button>
          </form>
            )}
          </div>
        )}

        {mode === 'signup' && (
          <p className="border-t border-zinc-200/80 pt-3.5 text-center text-[11px] text-zinc-500 dark:border-white/[0.07] dark:text-[#A1A1AA]">
            Teacher and staff accounts are provisioned by your school Principal or Administrator.
          </p>
        )}

        <div className="border-t border-zinc-200/80 pt-3.5 dark:border-white/[0.07]">
          <button
            type="button"
            onClick={() => enterGuestMode()}
            className="group w-full cursor-pointer rounded-xl border border-zinc-200/85 bg-zinc-50/75 p-3.5 text-left transition-[background-color,border-color,box-shadow] duration-150 hover:border-emerald-500/40 hover:bg-zinc-100/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:border-white/[0.08] dark:bg-white/[0.03] dark:hover:border-emerald-500/35 dark:hover:bg-white/[0.06]"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-emerald-500"
                />
                <span className="text-xs font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                  Explore as Guest
                </span>
              </div>
              <ArrowRight
                className="h-3.5 w-3.5 text-zinc-400 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-emerald-500"
                aria-hidden="true"
              />
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-zinc-500 dark:text-[#A1A1AA]">
              Preview the campus workspace with sample demo data
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {['Student', 'Teacher', 'Principal'].map((roleLabel) => (
                <span
                  key={roleLabel}
                  className="rounded-full border border-zinc-200/80 bg-white px-2 py-0.5 text-[10px] font-medium text-zinc-600 dark:border-white/[0.08] dark:bg-[#09090B] dark:text-zinc-400"
                >
                  {roleLabel}
                </span>
              ))}
            </div>
          </button>
        </div>

        {IS_DEV_PREVIEW_ENABLED && (
          <div className="rounded-md border border-dashed border-zinc-300 bg-zinc-50 p-3 dark:border-[#27272A] dark:bg-[#09090B]">
            <div className="flex items-center justify-between gap-2">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-medium text-zinc-800 dark:text-[#FAFAFA]">
                    Development Role Preview
                  </span>
                  <Badge variant="neutral">DEV</Badge>
                </div>
                <p className="text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                  UI layout check only.
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => enterPreview('student')}
              >
                Preview UI
              </Button>
            </div>
          </div>
        )}
      </div>
    </AuthLayout>
  );
}
