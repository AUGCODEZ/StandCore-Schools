import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useToast, type ToastItem } from '../../context/ToastContext';
import { cn } from '../../lib/cn';
import { FAST_TRANSITION } from '../../lib/motion';

function ToastIcon({ tone }: { tone: ToastItem['tone'] }) {
  if (tone === 'success') {
    return (
      <CheckCircle2
        className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500"
        aria-hidden="true"
      />
    );
  }
  if (tone === 'error') {
    return (
      <AlertCircle
        className="mt-0.5 h-4 w-4 shrink-0 text-rose-500"
        aria-hidden="true"
      />
    );
  }
  return (
    <Info
      className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400"
      aria-hidden="true"
    />
  );
}

/**
 * Non-shifting notification stack pinned bottom-right on desktop and top-safe on phones.
 * Uses compositor-only transforms and honors `prefers-reduced-motion`.
 */
export function ToastViewport() {
  const { toasts, dismissToast, pauseToast, resumeToast } = useToast();
  const prefersReducedMotion = useReducedMotion();

  return (
    <div
      aria-label="Notifications"
      className="pointer-events-none fixed inset-x-3 top-[calc(0.75rem+env(safe-area-inset-top))] z-[80] flex flex-col items-center gap-2 print:hidden sm:inset-x-auto sm:top-auto sm:right-5 sm:bottom-5 sm:w-[360px] sm:items-end"
    >
      <AnimatePresence initial={false}>
        {toasts.map((item) => (
          <motion.div
            key={item.id}
            layout={prefersReducedMotion ? false : 'position'}
            role={item.tone === 'error' ? 'alert' : 'status'}
            aria-live={item.tone === 'error' ? 'assertive' : 'polite'}
            initial={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, y: 8, scale: 0.97 }
            }
            animate={
              prefersReducedMotion
                ? { opacity: 1 }
                : { opacity: 1, y: 0, scale: 1 }
            }
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, y: 4, scale: 0.97 }
            }
            transition={FAST_TRANSITION}
            onMouseEnter={() => pauseToast(item.id)}
            onMouseLeave={() => resumeToast(item.id)}
            className={cn(
              'pointer-events-auto flex w-full max-w-[360px] items-start gap-2.5 rounded-xl border border-zinc-200/90 bg-white/95 p-3 text-xs shadow-[0_8px_30px_-8px_rgba(9,9,11,0.16)] backdrop-blur-md dark:border-white/[0.1] dark:bg-[#111113]/95 dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05),0_16px_40px_-10px_rgba(0,0,0,0.75)]',
            )}
          >
            <ToastIcon tone={item.tone} />

            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="font-medium tracking-[-0.01em] text-zinc-900 dark:text-[#FAFAFA]">
                {item.title}
              </p>
              {item.description && (
                <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-[#A1A1AA]">
                  {item.description}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => dismissToast(item.id)}
              aria-label="Dismiss notification"
              className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 dark:text-zinc-500 dark:hover:bg-white/[0.08] dark:hover:text-[#FAFAFA]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
