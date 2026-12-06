import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { ShieldCheck } from 'lucide-react';
import { BASE_TRANSITION } from '../../lib/motion';
import { ThemeToggle } from '../ui/ThemeToggle';

interface AuthLayoutProps {
  title: string;
  subtitle: string;
  children: ReactNode;
}

export function AuthLayout({ title, subtitle, children }: AuthLayoutProps) {
  return (
    <div className="flex min-h-screen flex-col bg-[#FAFAFA] text-[#09090B] transition-colors duration-200 dark:bg-[#09090B] dark:text-[#FAFAFA]">
      <header className="flex h-14 items-center justify-between border-b border-zinc-200 px-4 sm:px-6 dark:border-[#27272A]">
        <div className="flex items-center gap-2.5">
          <div
            aria-hidden="true"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-zinc-200 bg-zinc-900 font-mono text-[11px] font-semibold text-white dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
          >
            SC
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
              StandCore
            </span>
            <span className="font-mono text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
              Schools
            </span>
          </div>
        </div>

        <ThemeToggle compact />
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-8 sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={BASE_TRANSITION}
          className="w-full max-w-md space-y-4"
        >
          <div className="rounded-md border border-zinc-200 bg-white p-6 dark:border-[#27272A] dark:bg-[#111113]">
            <div className="mb-5 space-y-1">
              <h1 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
                {title}
              </h1>
              <p className="text-xs leading-relaxed text-zinc-500 dark:text-[#A1A1AA]">
                {subtitle}
              </p>
            </div>

            {children}
          </div>

          <div className="flex items-center justify-center gap-2 font-mono text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            <span>School-issued access &middot; RLS isolated</span>
          </div>
        </motion.div>
      </main>
    </div>
  );
}
