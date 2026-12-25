import { useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { cn } from '../../lib/cn';
import { FAST_TRANSITION } from '../../lib/motion';

interface TooltipProps {
  content: string;
  children: ReactNode;
  side?: 'top' | 'right' | 'bottom';
  disabled?: boolean;
}

export function Tooltip({
  content,
  children,
  side = 'top',
  disabled = false,
}: TooltipProps) {
  const [isOpen, setIsOpen] = useState(false);

  if (disabled) {
    return <>{children}</>;
  }

  const positionClasses =
    side === 'right'
      ? 'left-full top-1/2 ml-2 -translate-y-1/2'
      : side === 'bottom'
        ? 'left-1/2 top-full mt-2 -translate-x-1/2'
        : 'bottom-full left-1/2 mb-2 -translate-x-1/2';

  const offsetInitial =
    side === 'right' ? { opacity: 0, x: -4 } : { opacity: 0, y: side === 'bottom' ? -4 : 4 };

  return (
    <div
      className="relative inline-flex"
      onMouseEnter={() => setIsOpen(true)}
      onMouseLeave={() => setIsOpen(false)}
      onFocus={() => setIsOpen(true)}
      onBlur={() => setIsOpen(false)}
    >
      {children}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            role="tooltip"
            initial={offsetInitial}
            animate={{ opacity: 1, x: 0, y: 0 }}
            exit={offsetInitial}
            transition={FAST_TRANSITION}
            className={cn(
              'pointer-events-none absolute z-50 whitespace-nowrap rounded-lg border border-zinc-200/85 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-[#FAFAFA] shadow-lg dark:border-white/[0.1] dark:bg-[#18181B]',
              positionClasses,
            )}
          >
            {content}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
