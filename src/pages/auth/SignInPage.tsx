import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  BookOpen,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  Lock,
  Mail,
  User,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { IS_DEV_PREVIEW_ENABLED, useDevPreview } from '../../context/DevPreviewContext';
import { feedbackVariants } from '../../lib/motion';
import { getRememberSessionPreference } from '../../lib/supabase';
import {
  DEFAULT_DEMO_SCHOOL_CODE,
  isEmailFormat,
  validatePasswordStrength,
  type SelfServeRole,
} from '../../services';
import { AuthLayout } from '../../components/auth/AuthLayout';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';

interface SignInPageProps {
  onNavigateForgotPassword: () => void;
}

type AuthTabMode = 'signin' | 'signup';

interface SignUpConfirmationState {
  email: string;
  schoolCodeUsed: string;
  role: SelfServeRole;
}

export function SignInPage({ onNavigateForgotPassword }: SignInPageProps) {
  const { signIn, signUp, sessionExpired, clearSessionExpired } = useAuth();
  const { enterPreview } = useDevPreview();

  const [mode, setMode] = useState<AuthTabMode>('signin');

  // Sign In state
  const [schoolCode, setSchoolCode] = useState('');
  const [userIdentifier, setUserIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberSession, setRememberSession] = useState<boolean>(
    getRememberSessionPreference,
  );

  // Sign Up state
  const [fullName, setFullName] = useState('');
  const [signUpEmail, setSignUpEmail] = useState('');
  const [signUpPassword, setSignUpPassword] = useState('');
  const [showSignUpPassword, setShowSignUpPassword] = useState(false);
  const [signUpRole, setSignUpRole] = useState<SelfServeRole>('student');
  const [signUpSchoolCode, setSignUpSchoolCode] = useState('');
  const [signUpConfirmation, setSignUpConfirmation] =
    useState<SignUpConfirmationState | null>(null);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const trimmedIdentifier = userIdentifier.trim();
  const identifierNeedsSchoolCode =
    trimmedIdentifier.length > 0 && !isEmailFormat(trimmedIdentifier);

  const switchMode = (nextMode: AuthTabMode) => {
    setMode(nextMode);
    setErrorMessage(null);
    setSignUpConfirmation(null);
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
    }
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
    const result = await signUp({
      fullName: trimmedName,
      email: normalizedEmail,
      password: signUpPassword,
      role: signUpRole,
      schoolCode: signUpSchoolCode,
      rememberSession,
    });
    setIsSubmitting(false);

    if (result.error) {
      setErrorMessage(result.error);
      return;
    }

    if (result.needsEmailConfirmation) {
      setSignUpConfirmation({
        email: normalizedEmail,
        schoolCodeUsed: result.schoolCodeUsed ?? DEFAULT_DEMO_SCHOOL_CODE,
        role: signUpRole,
      });
    }
  };

  return (
    <AuthLayout
      title={mode === 'signin' ? 'Welcome back' : 'Create an account'}
      subtitle={
        mode === 'signin'
          ? 'Sign in with your email address or school-issued User ID.'
          : 'Register as a student or teacher to join your school campus.'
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
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="signin-school-id"
                  className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                >
                  School ID
                </label>
                <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                  {identifierNeedsSchoolCode
                    ? 'Required for User IDs'
                    : 'Optional with email'}
                </span>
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
                  required={identifierNeedsSchoolCode}
                  value={schoolCode}
                  onChange={(e) => setSchoolCode(e.target.value)}
                  placeholder="SCH-TEST (leave blank for email)"
                  className="h-9 w-full rounded-md border border-zinc-200 bg-white pr-3 pl-8 font-mono text-xs text-zinc-900 placeholder:font-sans placeholder:text-zinc-400 transition-colors focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-zinc-600"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="signin-user-id"
                className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
              >
                User ID or School Email
              </label>
              <div className="relative">
                <User
                  className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                  aria-hidden="true"
                />
                <input
                  id="signin-user-id"
                  type="text"
                  required
                  autoComplete="username"
                  value={userIdentifier}
                  onChange={(e) => setUserIdentifier(e.target.value)}
                  placeholder="name@example.com or STU-001"
                  className="h-9 w-full rounded-md border border-zinc-200 bg-white pr-3 pl-8 text-xs text-zinc-900 placeholder:text-zinc-400 transition-colors focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-zinc-600"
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
                  . Confirm your email to sign in as a{' '}
                  <span className="font-medium">{signUpConfirmation.role}</span> at{' '}
                  <span className="font-mono font-medium">
                    {signUpConfirmation.schoolCodeUsed}
                  </span>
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
          <form
            onSubmit={(e) => void handleSignUpSubmit(e)}
            className="space-y-3"
            noValidate
          >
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

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <span className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]">
                  Role
                </span>
                <div
                  role="radiogroup"
                  aria-label="Account role"
                  className="grid h-9 grid-cols-2 rounded-md border border-zinc-200 bg-zinc-50 p-0.5 dark:border-[#27272A] dark:bg-[#09090B]"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={signUpRole === 'student'}
                    onClick={() => setSignUpRole('student')}
                    className={`inline-flex cursor-pointer items-center justify-center gap-1 rounded-[5px] text-xs font-medium transition-colors ${
                      signUpRole === 'student'
                        ? 'bg-white text-zinc-900 shadow-xs dark:bg-[#18181B] dark:text-[#FAFAFA]'
                        : 'text-zinc-500 hover:text-zinc-900 dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]'
                    }`}
                  >
                    <GraduationCap className="h-3 w-3" aria-hidden="true" />
                    <span>Student</span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={signUpRole === 'teacher'}
                    onClick={() => setSignUpRole('teacher')}
                    className={`inline-flex cursor-pointer items-center justify-center gap-1 rounded-[5px] text-xs font-medium transition-colors ${
                      signUpRole === 'teacher'
                        ? 'bg-white text-zinc-900 shadow-xs dark:bg-[#18181B] dark:text-[#FAFAFA]'
                        : 'text-zinc-500 hover:text-zinc-900 dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]'
                    }`}
                  >
                    <BookOpen className="h-3 w-3" aria-hidden="true" />
                    <span>Teacher</span>
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="signup-school-code"
                    className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
                  >
                    School Code
                  </label>
                  <span className="text-[10px] text-zinc-400 dark:text-zinc-500">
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
                    placeholder={DEFAULT_DEMO_SCHOOL_CODE}
                    className="h-9 w-full rounded-md border border-zinc-200 bg-white pr-2.5 pl-8 font-mono text-xs text-zinc-900 placeholder:text-zinc-400 transition-colors focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-zinc-600"
                  />
                </div>
              </div>
            </div>

            <p className="text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
              Leave School Code blank to join the active demo campus (
              <span className="font-mono font-medium">{DEFAULT_DEMO_SCHOOL_CODE}</span>
              ).
            </p>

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
              loadingText="Creating account…"
            >
              Create Account
            </Button>
          </form>
        )}

        <p className="border-t border-zinc-200 pt-3.5 text-center text-[11px] text-zinc-500 dark:border-[#27272A] dark:text-[#A1A1AA]">
          {mode === 'signin'
            ? 'Email sign-in works without a School ID. User ID sign-in requires your School ID.'
            : 'Self-serve registration provisions Student or Teacher access only.'}
        </p>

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
