import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Copy, Link2, Printer, QrCode, X } from 'lucide-react';
import { modalBackdropVariants, modalContentVariants } from '../../lib/motion';
import { buildInviteJoinUrl } from '../../services';
import type { SchoolInviteCode } from '../../types/database';
import { Button } from '../ui/Button';
import { QrCodeSvg } from '../ui/QrCodeSvg';

interface ClassroomJoinPassModalProps {
  invite: SchoolInviteCode | null;
  schoolName: string;
  isGuestMode?: boolean;
  onClose: () => void;
}

export function ClassroomJoinPassModal({
  invite,
  schoolName,
  isGuestMode = false,
  onClose,
}: ClassroomJoinPassModalProps) {
  const [copiedMode, setCopiedMode] = useState<'code' | 'link' | null>(null);

  const copyText = async (value: string, mode: 'code' | 'link') => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      }
      setCopiedMode(mode);
      setTimeout(() => setCopiedMode(null), 1800);
    } catch {
      setCopiedMode(mode);
      setTimeout(() => setCopiedMode(null), 1800);
    }
  };

  const handlePrint = () => {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  };

  const inviteUrl = invite ? buildInviteJoinUrl(invite.code) : '';
  const displayHost = inviteUrl.replace(/^https?:\/\//, '').split('/register')[0];
  const gradeSection = invite
    ? [invite.grade_level, invite.section].filter(Boolean).join(' - ')
    : '';

  return (
    <AnimatePresence>
      {invite && (
        <motion.div
          key="classroom-join-pass-backdrop"
          variants={modalBackdropVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          role="dialog"
          aria-modal="true"
          aria-labelledby="classroom-join-pass-title"
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <motion.div
            variants={modalContentVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-2xl rounded-b-none border border-zinc-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl sm:max-h-[85dvh] sm:rounded-xl sm:pb-0 dark:border-[#27272A] dark:bg-[#111113]"
          >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-zinc-200 px-5 py-4 dark:border-[#27272A]">
          <div className="min-w-0">
            <h3
              id="classroom-join-pass-title"
              className="truncate text-sm font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]"
            >
              {schoolName} — Class Join Pass
            </h3>
            <p className="mt-0.5 truncate text-xs text-zinc-500 dark:text-[#A1A1AA]">
              {invite.label}
              {gradeSection ? ` · ${gradeSection}` : ''}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-md p-1 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-900 sm:min-h-0 sm:min-w-0 dark:hover:bg-white/10 dark:hover:text-[#FAFAFA]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-4 px-5 py-5">
          {isGuestMode && (
            <div className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-3 py-1.5 text-center text-[11px] font-medium text-cyan-700 dark:text-cyan-300">
              Guest Preview — Sample printable classroom pass
            </div>
          )}

          {/* Scannable Vector QR Box */}
          <div className="flex flex-col items-center justify-center gap-2.5">
            <div className="relative rounded-xl border border-cyan-500/40 bg-white p-3.5 shadow-[0_0_24px_rgba(34,211,238,0.16)]">
              <QrCodeSvg
                value={inviteUrl}
                size={184}
                fgColor="#09090B"
                bgColor="#FFFFFF"
                label={`QR Code for class join pass ${invite.code}`}
              />
            </div>

            <div className="flex items-center gap-1.5 font-mono text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
              <QrCode className="h-3 w-3 text-cyan-500" aria-hidden="true" />
              <span className="break-all text-center">
                {displayHost}/register?invite={invite.code}
              </span>
            </div>
          </div>

          {/* Join Code Pill */}
          <button
            type="button"
            onClick={() => void copyText(invite.code, 'code')}
            className="flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-2.5 font-mono text-sm font-semibold tracking-wider text-zinc-900 transition-colors hover:border-cyan-500/50 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#FAFAFA]"
          >
            <span>JOIN CODE: {invite.code}</span>
            {copiedMode === 'code' ? (
              <Check className="h-4 w-4 text-emerald-500" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
            )}
          </button>

          {/* 3-Step Student Instructions */}
          <ol className="space-y-1.5 rounded-lg border border-zinc-200 bg-zinc-50/70 px-3.5 py-3 text-xs text-zinc-600 dark:border-[#27272A] dark:bg-[#09090B]/70 dark:text-[#A1A1AA]">
            <li>
              1. Scan QR code or visit{' '}
              <span className="font-medium text-cyan-600 dark:text-cyan-400">
                {displayHost}/register
              </span>
            </li>
            <li>
              2. Code{' '}
              <span className="font-mono font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                {invite.code}
              </span>{' '}
              will pre-fill automatically
            </li>
            <li>3. Complete your student profile</li>
          </ol>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 bg-zinc-50/60 px-5 py-3.5 dark:border-[#27272A] dark:bg-[#09090B]/60">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={handlePrint}
              className="bg-cyan-500 text-slate-950 hover:bg-cyan-400 dark:bg-cyan-400 dark:text-slate-950 dark:hover:bg-cyan-300"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              Print Pass / Project to Board
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void copyText(inviteUrl, 'link')}
            >
              {copiedMode === 'link' ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
              ) : (
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {copiedMode === 'link' ? 'Copied Link' : 'Copy Invite Link'}
            </Button>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
