import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, CheckCircle2, Eye, EyeOff, Lock } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { cn } from '../../lib/cn';
import { feedbackVariants } from '../../lib/motion';
import { updatePassword, validatePasswordStrength } from '../../services';
import { AuthLayout } from '../../components/auth/AuthLayout';
import { Button } from '../../components/ui/Button';

interface ResetPasswordPageProps {
  onBackToSignIn: () => void;
  onRequestNewLink: () => void;
}

export function ResetPasswordPage({
  onBackToSignIn,
  onRequestNewLink,
}: ResetPasswordPageProps) {
  const { session, completePasswordRecovery } = useAuth();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isResetComplete, setIsResetComplete] = useState(false);

  const checks = [
    { label: 'At least 10 characters', met: newPassword.length >= 10 },
    { label: 'One uppercase letter', met: /[A-Z]/.test(newPassword) },
    { label: 'One lowercase letter', met: /[a-z]/.test(newPassword) },
    { label: 'One number', met: /\d/.test(newPassword) },
    {
      label: 'Passwords match',
      met: Boolean(newPassword) && newPassword === confirmPassword,
    },
  ];

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    const strengthError = validatePasswordStrength(newPassword);
    if (strengthError) {
      setErrorMessage(strengthError);
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    const result = await updatePassword(newPassword);
    setIsSubmitting(false);

    if (result.error) {
      setErrorMessage(result.error.message);
      return;
    }

    setIsResetComplete(true);
  };

  if (!session && !isResetComplete) {
    return (
      <AuthLayout
        title="Recovery link invalid or expired"
        subtitle="Open the reset link from your email or request a new one."
      >
        <div className="space-y-2.5">
          <Button className="w-full" onClick={onRequestNewLink}>
            Request New Recovery Link
          </Button>
          <Button variant="secondary" className="w-full" onClick={onBackToSignIn}>
            Back to Sign In
          </Button>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Reset password"
      subtitle="Set a new password for your school account."
    >
      {isResetComplete ? (
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-md border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs dark:border-emerald-500/25 dark:bg-emerald-500/10">
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="font-medium text-zinc-900 dark:text-[#FAFAFA]">
                Password updated
              </p>
              <p className="text-zinc-600 dark:text-[#A1A1AA]">
                Continue to your school portal.
              </p>
            </div>
          </div>

          <Button
            className="w-full"
            onClick={() => void completePasswordRecovery()}
          >
            Continue
          </Button>
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5" noValidate>
          <div className="space-y-1">
            <label
              htmlFor="reset-new-password"
              className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
            >
              New Password
            </label>
            <div className="relative">
              <Lock
                className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                aria-hidden="true"
              />
              <input
                id="reset-new-password"
                type={showNew ? 'text' : 'password'}
                required
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Enter new password"
                className="h-9 w-full rounded-md border border-zinc-200 bg-white pr-9 pl-8 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600"
              />
              <button
                type="button"
                onClick={() => setShowNew((prev) => !prev)}
                aria-label={showNew ? 'Hide new password' : 'Show new password'}
                className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-[#FAFAFA]"
              >
                {showNew ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="reset-confirm-password"
              className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
            >
              Confirm Password
            </label>
            <div className="relative">
              <Lock
                className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                aria-hidden="true"
              />
              <input
                id="reset-confirm-password"
                type={showConfirm ? 'text' : 'password'}
                required
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="h-9 w-full rounded-md border border-zinc-200 bg-white pr-9 pl-8 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600"
              />
              <button
                type="button"
                onClick={() => setShowConfirm((prev) => !prev)}
                aria-label={
                  showConfirm ? 'Hide confirm password' : 'Show confirm password'
                }
                className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer rounded p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-[#FAFAFA]"
              >
                {showConfirm ? (
                  <EyeOff className="h-3.5 w-3.5" />
                ) : (
                  <Eye className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          <ul className="space-y-1 rounded-md border border-zinc-200 bg-zinc-50 p-3 font-mono text-[11px] dark:border-[#27272A] dark:bg-[#09090B]">
            {checks.map((item) => (
              <li
                key={item.label}
                className={cn(
                  'flex items-center gap-2 transition-colors',
                  item.met
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-zinc-500 dark:text-[#A1A1AA]',
                )}
              >
                <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </li>
            ))}
          </ul>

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
            loadingText="Updating…"
          >
            Update Password
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
