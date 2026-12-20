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
        'rounded-md border border-zinc-200 bg-white p-4 transition-[background-color,border-color,box-shadow] duration-150 dark:border-[#27272A] dark:bg-[#111113]',
        interactive &&
          'hover:border-emerald-500/40 hover:shadow-[0_0_20px_-6px_rgba(16,185,129,0.16)] dark:hover:border-emerald-500/35 dark:hover:shadow-[0_0_22px_-6px_rgba(16,185,129,0.2)]',
        className,
      )}
      {...props}
    >
      {children}
    </motion.div>
  );
}
