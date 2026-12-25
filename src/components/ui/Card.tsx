import type { ReactNode } from 'react';
import { motion, type HTMLMotionProps } from 'framer-motion';
import { cn } from '../../lib/cn';
import { FAST_TRANSITION } from '../../lib/motion';

interface CardProps extends Omit<HTMLMotionProps<'div'>, 'children'> {
  children: ReactNode;
  interactive?: boolean;
}

export function Card({
  className,
  children,
  interactive = false,
  ...props
}: CardProps) {
  return (
    <motion.div
      whileHover={interactive ? { y: -1 } : undefined}
      transition={FAST_TRANSITION}
      className={cn(
        'rounded-xl border border-zinc-200/85 bg-white p-4 shadow-[0_1px_2px_rgba(9,9,11,0.03)] transition-[background-color,border-color,box-shadow] duration-150 dark:border-white/[0.08] dark:bg-[#111113] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]',
        interactive &&
          'hover:border-emerald-500/35 hover:shadow-[0_4px_20px_-6px_rgba(16,185,129,0.14)] dark:hover:border-emerald-500/30 dark:hover:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06),0_8px_24px_-8px_rgba(16,185,129,0.18)]',
        className,
      )}
      {...props}
    >
      {children}
    </motion.div>
  );
}
