import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, CheckCircle2, Mail } from 'lucide-react';
import { feedbackVariants } from '../../lib/motion';
import { requestPasswordReset } from '../../services';
import { AuthLayout } from '../../components/auth/AuthLayout';
import { Button } from '../../components/ui/Button';

interface ForgotPasswordPageProps {
  onBackToSignIn: () => void;
}

export function ForgotPasswordPage({ onBackToSignIn }: ForgotPasswordPageProps) {
  const [email, setEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);
    setIsSubmitting(true);

    const result = await requestPasswordReset(email);
    setIsSubmitting(false);

    if (result.error) {
      setErrorMessage(result.error.message);
      return;
    }

    setSubmitted(true);
  };

  return (
    <AuthLayout
      title="Password recovery"
      subtitle="Enter your school email to request a password reset link."
    >
      <div className="space-y-4">
        {submitted ? (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-md border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs dark:border-emerald-500/25 dark:bg-emerald-500/10">
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <p className="font-medium text-zinc-900 dark:text-[#FAFAFA]">
                  Recovery email requested
                </p>
                <p className="leading-relaxed text-zinc-600 dark:text-[#A1A1AA]">
                  If an account matches this email, a reset link has been sent.
                </p>
              </div>
            </div>

            <Button variant="secondary" className="w-full" onClick={onBackToSignIn}>
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to Sign In
            </Button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4" noValidate>
            <div className="space-y-1">
              <label
                htmlFor="recovery-email"
                className="block text-xs font-medium text-zinc-700 dark:text-[#FAFAFA]"
              >
                School Email
              </label>
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                  aria-hidden="true"
                />
                <input
                  id="recovery-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@school.edu"
                  className="h-9 w-full rounded-md border border-zinc-200 bg-white pr-3 pl-8 text-xs text-zinc-900 placeholder:text-zinc-400 transition-colors focus:border-zinc-400 focus:outline-none dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA] dark:placeholder:text-zinc-600 dark:focus:border-zinc-600"
                />
              </div>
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
              loadingText="Sending…"
            >
              Send Recovery Link
            </Button>

            <button
              type="button"
              onClick={onBackToSignIn}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 py-1 text-xs text-zinc-500 transition-colors hover:text-zinc-900 dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to Sign In
            </button>
          </form>
        )}
      </div>
    </AuthLayout>
  );
}
