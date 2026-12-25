import { useId } from 'react';
import { motion } from 'framer-motion';
import { cn } from '../../lib/cn';
import { INDICATOR_SPRING } from '../../lib/motion';

interface AnimatedTabsProps<T extends string> {
  tabs: readonly T[];
  activeTab: T;
  onChange: (tab: T) => void;
  ariaLabel?: string;
  size?: 'sm' | 'md';
  className?: string;
  tabBadges?: Partial<Record<T, string>>;
}

export function AnimatedTabs<T extends string>({
  tabs,
  activeTab,
  onChange,
  ariaLabel = 'Tabs',
  size = 'md',
  className,
  tabBadges,
}: AnimatedTabsProps<T>) {
  const layoutGroupId = useId();

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        'inline-flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-lg border border-zinc-200/85 bg-zinc-100/80 p-0.5 sm:flex-wrap dark:border-white/[0.08] dark:bg-white/[0.03]',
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
              'relative min-h-11 shrink-0 cursor-pointer rounded-md font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 lg:min-h-0',
              size === 'sm' ? 'px-3 py-2 text-xs lg:px-2.5 lg:py-1' : 'px-3.5 py-2 text-xs lg:px-3 lg:py-1.5',
              isActive
                ? 'text-zinc-900 dark:text-[#FAFAFA]'
                : 'text-zinc-600 hover:text-zinc-900 dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]',
            )}
          >
            {isActive && (
              <motion.span
                layoutId={`tabs-pill-${layoutGroupId}`}
                transition={INDICATOR_SPRING}
                aria-hidden="true"
                className="absolute inset-0 rounded-md border border-zinc-200/90 bg-white shadow-2xs dark:border-white/[0.1] dark:bg-[#18181B]"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              <span>{tab}</span>
              {tabBadges?.[tab] && (
                <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wider text-cyan-600 uppercase dark:bg-cyan-400/15 dark:text-cyan-300">
                  {tabBadges[tab]}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
