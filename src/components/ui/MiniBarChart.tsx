import { motion } from 'framer-motion';
import { cn } from '../../lib/cn';
import { MOTION_EASE } from '../../lib/motion';
import { AnimatedNumber } from './AnimatedNumber';

export interface BarSeriesItem {
  label: string;
  value: number;
  tone?: 'emerald' | 'amber' | 'sky' | 'slate';
}

interface MiniBarChartProps {
  items: readonly BarSeriesItem[];
  emptyCaption?: string;
}

const TONE_CLASSES: Record<NonNullable<BarSeriesItem['tone']>, string> = {
  emerald: 'bg-emerald-500 dark:bg-emerald-400',
  amber: 'bg-amber-500 dark:bg-amber-400',
  sky: 'bg-cyan-500 dark:bg-cyan-400',
  slate: 'bg-zinc-400 dark:bg-zinc-500',
};

export function MiniBarChart({ items, emptyCaption }: MiniBarChartProps) {
  const maxValue = Math.max(...items.map((item) => item.value), 1);
  const total = items.reduce((sum, item) => sum + item.value, 0);

  return (
    <div className="space-y-3">
      <div className="space-y-2.5">
        {items.map((item, index) => {
          const widthPercent =
            total === 0 ? 0 : Math.max(4, Math.round((item.value / maxValue) * 100));
          const tone = item.tone ?? 'emerald';
          return (
            <div key={item.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-600 dark:text-[#A1A1AA]">
                  {item.label}
                </span>
                <span className="font-mono text-xs font-medium tabular-nums text-zinc-900 dark:text-[#FAFAFA]">
                  {total === 0 ? (
                    '0'
                  ) : (
                    <AnimatedNumber
                      value={item.value}
                      animationKey={`bar:${item.label}`}
                    />
                  )}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-sm bg-zinc-100 dark:bg-zinc-900">
                <motion.div
                  style={{ width: `${widthPercent}%` }}
                  initial={{ scaleX: 0, opacity: 0.65 }}
                  animate={{ scaleX: 1, opacity: 1 }}
                  transition={{
                    duration: 0.4,
                    delay: Math.min(index * 0.04, 0.16),
                    ease: MOTION_EASE,
                  }}
                  className={cn('h-full origin-left rounded-sm', TONE_CLASSES[tone])}
                />
              </div>
            </div>
          );
        })}
      </div>

      {total === 0 && emptyCaption && (
        <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">{emptyCaption}</p>
      )}
    </div>
  );
}
