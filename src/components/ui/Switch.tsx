import { motion } from 'framer-motion';
import { cn } from '../../lib/cn';
import { FAST_TRANSITION } from '../../lib/motion';

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled = false,
}: SwitchProps) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <div className="text-xs font-medium text-zinc-900 dark:text-[#FAFAFA]">
          {label}
        </div>
        {description && (
          <p className="text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
            {description}
          </p>
        )}
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border p-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50',
          checked
            ? 'border-emerald-600 bg-emerald-600 dark:border-emerald-500 dark:bg-emerald-500'
            : 'border-zinc-300 bg-zinc-200 dark:border-[#27272A] dark:bg-zinc-900',
        )}
      >
        <motion.span
          layout
          transition={FAST_TRANSITION}
          className={cn(
            'block h-3.5 w-3.5 rounded-full bg-white',
            checked ? 'ml-auto' : 'mr-auto',
          )}
        />
      </button>
    </div>
  );
}
