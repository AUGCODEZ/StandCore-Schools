import { useId } from 'react';
import { motion } from 'framer-motion';
import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { cn } from '../../lib/cn';
import { FAST_TRANSITION } from '../../lib/motion';
import type { ThemePreference } from '../../types/theme';

const THEME_OPTIONS: ReadonlyArray<{
  value: ThemePreference;
  label: string;
  Icon: typeof Sun;
}> = [
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
  { value: 'system', label: 'System', Icon: Monitor },
];

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { theme, setTheme } = useTheme();
  const layoutGroupId = useId();

  return (
    <div
      role="group"
      aria-label="Color theme"
      className="inline-flex items-center rounded-md border border-zinc-200 bg-zinc-100 p-0.5 transition-colors duration-200 dark:border-[#27272A] dark:bg-[#09090B]"
    >
      {THEME_OPTIONS.map(({ value, label, Icon }) => {
        const isActive = theme === value;
        return (
          <button
            key={value}
            type="button"
            onClick={() => setTheme(value)}
            aria-pressed={isActive}
            aria-label={`${label} theme`}
            title={`${label} theme`}
            className={cn(
              'relative inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-sm px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 lg:min-h-0 lg:px-2',
              isActive
                ? 'text-zinc-900 dark:text-[#FAFAFA]'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-[#A1A1AA] dark:hover:text-[#FAFAFA]',
            )}
          >
            {isActive && (
              <motion.span
                layoutId={`theme-pill-${layoutGroupId}`}
                transition={FAST_TRANSITION}
                aria-hidden="true"
                className="absolute inset-0 rounded-sm border border-zinc-200 bg-white dark:border-[#27272A] dark:bg-[#18181B]"
              />
            )}
            <Icon className="relative z-10 h-3.5 w-3.5" aria-hidden="true" />
            {!compact && (
              <span className="relative z-10 hidden xl:inline">{label}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
