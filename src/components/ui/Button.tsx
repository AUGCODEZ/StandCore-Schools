import type { ReactNode } from 'react';
import { motion, type HTMLMotionProps } from 'framer-motion';
import { Check, Loader2 } from 'lucide-react';
import { cn } from '../../lib/cn';
import { FAST_TRANSITION } from '../../lib/motion';

type ButtonVariant = 'primary' | 'secondary' | 'ghost';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  loadingText?: string;
  isSuccess?: boolean;
  successText?: string;
  children: ReactNode;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-emerald-600 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_1px_2px_rgba(0,0,0,0.08)] hover:bg-emerald-500 focus-visible:ring-emerald-500 dark:bg-emerald-500 dark:text-zinc-950 dark:hover:bg-emerald-400',
  secondary:
    'border border-zinc-200/90 bg-white text-zinc-800 shadow-[0_1px_2px_rgba(9,9,11,0.03)] hover:bg-zinc-50 focus-visible:ring-emerald-500 dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-[#FAFAFA] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] dark:hover:border-white/[0.14] dark:hover:bg-white/[0.08]',
  ghost:
    'text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-900 focus-visible:ring-emerald-500 dark:text-[#A1A1AA] dark:hover:bg-white/[0.06] dark:hover:text-[#FAFAFA]',
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'min-h-11 min-w-11 px-3 text-xs lg:min-h-0 lg:min-w-0 lg:h-7 lg:px-2.5',
  md: 'min-h-11 min-w-11 px-3.5 text-xs lg:min-h-0 lg:min-w-0 lg:h-8 lg:px-3',
  lg: 'min-h-11 min-w-11 px-4 text-sm lg:min-h-0 lg:min-w-0 lg:h-9 lg:px-4',
};

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  type = 'button',
  isLoading = false,
  loadingText,
  isSuccess = false,
  successText,
  disabled,
  children,
  ...props
}: ButtonProps) {
  const isDisabled = disabled || isLoading;

  return (
    <motion.button
      type={type}
      disabled={isDisabled}
      whileTap={isDisabled ? undefined : { scale: 0.985 }}
      transition={FAST_TRANSITION}
      className={cn(
        'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg font-medium tracking-[-0.01em] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-white disabled:pointer-events-none disabled:opacity-50 dark:focus-visible:ring-offset-[#09090B]',
        variantClasses[variant],
        sizeClasses[size],
        className,
      )}
      {...props}
    >
      {isLoading ? (
        <>
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          <span>{loadingText ?? children}</span>
        </>
      ) : isSuccess ? (
        <>
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{successText ?? children}</span>
        </>
      ) : (
        children
      )}
    </motion.button>
  );
}
