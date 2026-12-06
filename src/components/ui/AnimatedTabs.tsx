import { useId } from 'react';
import { motion } from 'framer-motion';
import { cn } from '../../lib/cn';
import { FAST_TRANSITION } from '../../lib/motion';

interface AnimatedTabsProps<T extends string> {
  tabs: readonly T[];
  activeTab: T;
  onChange: (tab: T) => void;
  ariaLabel?: string;
  size?: 'sm' | 'md';
  className?: string;
}

export function AnimatedTabs<T extends string>({
  tabs,
  activeTab,
  onChange,
  ariaLabel = 'Tabs',
  size = 'md',
  className,
}: AnimatedTabsProps<T>) {
  const layoutGroupId = useId();

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        'inline-flex flex-wrap items-center gap-1 rounded-md border border-zinc-200 bg-zinc-100 p-0.5 dark:border-[#27272A] dark:bg-[#09090B]',
        className,
      )}
    >
      {tabs.map((tab) => {
        const isActive = activeTab === tab;
        return (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab)}
            className={cn(
              'relative cursor-pointer rounded-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500',
              size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-xs',
              isActive
                ? 'text-zinc-900 dark:text-[#FAFAFA]'
                : 'text-zinc-600 hover:text-zinc-900 dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]',
            )}
          >
            {isActive && (
              <motion.span
                layoutId={`tabs-pill-${layoutGroupId}`}
                transition={FAST_TRANSITION}
                aria-hidden="true"
                className="absolute inset-0 rounded-sm border border-zinc-200 bg-white dark:border-[#27272A] dark:bg-[#18181B]"
              />
            )}
            <span className="relative z-10">{tab}</span>
          </button>
        );
      })}
    </div>
  );
}
