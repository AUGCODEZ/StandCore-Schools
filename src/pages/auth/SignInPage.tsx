import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, Building2, Eye, EyeOff, Lock, User } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { IS_DEV_PREVIEW_ENABLED, useDevPreview } from '../../context/DevPreviewContext';
import { feedbackVariants } from '../../lib/motion';
import { getRememberSessionPreference } from '../../lib/supabase';
import { AuthLayout } from '../../components/auth/AuthLayout';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';

interface SignInPageProps {
  onNavigateForgotPassword: () => void;
}

export function SignInPage({ onNavigateForgotPassword }: SignInPageProps) {
  const { signIn, sessionExpired, clearSessionExpired } = useAuth();
  const { enterPreview } = useDevPreview();

  const [schoolCode, setSchoolCode] = useState('');
  const [userIdentifier, setUserIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberSession, setRememberSession] = useState<boolean>(
    getRememberSessionPreference,
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    clearSessionExpired();

    if (!userIdentifier.trim()) {
      setErrorMessage('Enter your school user ID or email.');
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

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in with your school-issued credentials."
    >
      <div className="space-y-4">
        <AnimatePresence>
          {sessionExpired && (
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

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5" noValidate>
          <div className="space-y-1">
            <label
              htmlFor="signin-school-id"
              className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
            >
              School ID
            </label>
            <div className="relative">
              <Building2
                className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                aria-hidden="true"
              />
              <input
                id="signin-school-id"
                type="text"
                autoComplete="organization"
                value={schoolCode}
                onChange={(e) => setSchoolCode(e.target.value)}
                placeholder="SCH-001"
                className="h-9 w-full rounded-md border border-zinc-200 bg-white pr-3 pl-8 font-mono text-xs text-zinc-900 placeholder:text-zinc-400 transition-colors focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-zinc-600"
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
                placeholder="STU-001 or name@school.edu"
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

        <p className="border-t border-zinc-200 pt-3.5 text-center text-[11px] text-zinc-500 dark:border-[#27272A] dark:text-[#A1A1AA]">
          Accounts are issued by your school office.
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
