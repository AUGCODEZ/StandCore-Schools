import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import { ShieldCheck } from 'lucide-react';
import { BASE_TRANSITION } from '../../lib/motion';
import { BrandLogo } from '../ui/BrandLogo';
import { ThemeToggle } from '../ui/ThemeToggle';

interface AuthLayoutProps {
  title: string;
  subtitle: string;
  children: ReactNode;
}

export function AuthLayout({ title, subtitle, children }: AuthLayoutProps) {
  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-[#FAFAFA] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-[#09090B] transition-colors duration-200 dark:bg-[#09090B] dark:text-[#FAFAFA]">
      {/* Architectural Hairline Grid & Subtle Ambient Depth */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 [mask-image:radial-gradient(ellipse_70%_55%_at_50%_20%,black_30%,transparent_100%)]"
      >
        <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(9,9,11,0.035)_1px,transparent_1px),linear-gradient(to_bottom,rgba(9,9,11,0.035)_1px,transparent_1px)] bg-[size:48px_48px] dark:bg-[linear-gradient(to_right,rgba(255,255,255,0.035)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.035)_1px,transparent_1px)]" />
        <div className="absolute -top-32 left-1/2 h-[380px] w-[620px] -translate-x-1/2 rounded-full bg-emerald-500/[0.06] blur-3xl dark:bg-emerald-500/[0.08]" />
      </div>

      <header className="relative z-10 flex h-14 items-center justify-between border-b border-zinc-200/80 bg-white/70 px-4 backdrop-blur-md sm:px-6 dark:border-white/[0.07] dark:bg-[#09090B]/70">
        <div className="flex items-center gap-2.5">
          <BrandLogo size="sm" />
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

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-8 sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={BASE_TRANSITION}
          className="w-full max-w-md space-y-4"
        >
          <div className="rounded-2xl border border-zinc-200/85 bg-white p-6 shadow-[0_1px_2px_rgba(9,9,11,0.04),0_12px_32px_-8px_rgba(9,9,11,0.06)] dark:border-white/[0.08] dark:bg-[#111113] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05),0_20px_50px_-12px_rgba(0,0,0,0.65)]">
            <div className="mb-5 space-y-2.5">
              <BrandLogo size="md" />
              <div className="space-y-1">
                <h1 className="text-lg font-semibold tracking-[-0.02em] text-zinc-900 dark:text-[#FAFAFA]">
                  {title}
                </h1>
                <p className="text-xs leading-relaxed text-zinc-500 dark:text-[#A1A1AA]">
                  {subtitle}
                </p>
              </div>
            </div>

            {children}
          </div>

          <div className="flex items-center justify-center gap-2 text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            <span>Private school workspace</span>
          </div>
        </motion.div>
      </main>
    </div>
  );
}
