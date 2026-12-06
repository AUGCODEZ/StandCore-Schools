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
        'rounded-md border border-zinc-200 bg-white p-4 transition-[background-color,border-color] duration-150 dark:border-[#27272A] dark:bg-[#111113]',
        interactive && 'hover:border-zinc-300 dark:hover:border-zinc-700',
        className,
      )}
      {...props}
    >
      {children}
    </motion.div>
  );
}
