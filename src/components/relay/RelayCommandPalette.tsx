import { AtSign, Command, FileText, Hash, ShieldAlert } from 'lucide-react';
import { motion } from 'framer-motion';
import { cn } from '../../lib/cn';
import { FAST_TRANSITION } from '../../lib/motion';
import type { RelayMentionItem, RelaySlashCommand } from '../../lib/relayCommands';

export type RelayPaletteMode =
  | {
      type: 'slash';
      items: readonly RelaySlashCommand[];
    }
  | {
      type: 'mention';
      items: readonly RelayMentionItem[];
    };

interface RelayCommandPaletteProps {
  mode: RelayPaletteMode;
  activeIndex: number;
  onHighlight: (index: number) => void;
  onSelectSlash: (command: RelaySlashCommand) => void;
  onSelectMention: (mention: RelayMentionItem) => void;
}

/**
 * Floating keyboard-navigable palette for `/` slash commands and `@` context mentions.
 */
export function RelayCommandPalette({
  mode,
  activeIndex,
  onHighlight,
  onSelectSlash,
  onSelectMention,
}: RelayCommandPaletteProps) {
  const isSlash = mode.type === 'slash';
  const items = mode.items;

  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 4 }}
      transition={FAST_TRANSITION}
      className="absolute right-3 bottom-full left-3 z-30 mb-2 overflow-hidden rounded-md border border-zinc-200 bg-white shadow-lg dark:border-[#27272A] dark:bg-[#111113]"
    >
      <div className="flex items-center justify-between border-b border-zinc-200 bg-zinc-50 px-3 py-1.5 dark:border-[#27272A] dark:bg-[#09090B]">
        <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-zinc-500 dark:text-[#A1A1AA]">
          {isSlash ? (
            <Command className="h-3 w-3 text-emerald-500" aria-hidden="true" />
          ) : (
            <AtSign className="h-3 w-3 text-emerald-500" aria-hidden="true" />
          )}
          <span>{isSlash ? 'Slash Commands' : 'Context Mentions'}</span>
        </div>
        <span className="font-mono text-[10px] text-zinc-400 dark:text-zinc-500">
          Up/Down · Enter · Esc
        </span>
      </div>

      {items.length === 0 ? (
        <div className="px-3 py-2.5 font-mono text-xs text-zinc-500 dark:text-[#A1A1AA]">
          {isSlash
            ? 'No matching commands. Try /report, /notice, /poll, or /summarize.'
            : 'No matching context. Type @announcements or @SC-2041.'}
        </div>
      ) : (
        <ul
          role="listbox"
          aria-label={isSlash ? 'Relay slash commands' : 'Relay context mentions'}
          className="max-h-52 divide-y divide-zinc-100 overflow-y-auto dark:divide-zinc-800/70"
        >
          {isSlash
            ? mode.items.map((cmd, idx) => {
                const selected = idx === activeIndex;
                return (
                  <li key={cmd.command} role="option" aria-selected={selected}>
                    <button
                      type="button"
                      onMouseEnter={() => onHighlight(idx)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        onSelectSlash(cmd);
                      }}
                      className={cn(
                        'flex w-full cursor-pointer items-center justify-between gap-3 px-3 py-2 text-left text-xs transition-colors',
                        selected
                          ? 'bg-zinc-100 dark:bg-[#18181B]'
                          : 'hover:bg-zinc-50 dark:hover:bg-[#18181B]/60',
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="inline-flex items-center rounded border border-zinc-200 bg-white px-1.5 py-0.5 font-mono text-[11px] font-medium text-emerald-700 dark:border-[#27272A] dark:bg-[#09090B] dark:text-emerald-400">
                          {cmd.command}
                        </span>
                        <div className="min-w-0">
                          <div className="truncate font-medium text-zinc-900 dark:text-[#FAFAFA]">
                            {cmd.label}
                          </div>
                          <div className="truncate text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                            {cmd.description}
                          </div>
                        </div>
                      </div>

                      <span className="shrink-0 font-mono text-[10px] uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                        {cmd.hint}
                      </span>
                    </button>
                  </li>
                );
              })
            : mode.items.map((mention, idx) => {
                const selected = idx === activeIndex;
                return (
                  <li key={mention.id} role="option" aria-selected={selected}>
                    <button
                      type="button"
                      onMouseEnter={() => onHighlight(idx)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        onSelectMention(mention);
                      }}
                      className={cn(
                        'flex w-full cursor-pointer items-center justify-between gap-3 px-3 py-2 text-left text-xs transition-colors',
                        selected
                          ? 'bg-zinc-100 dark:bg-[#18181B]'
                          : 'hover:bg-zinc-50 dark:hover:bg-[#18181B]/60',
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border border-zinc-200 bg-white text-zinc-500 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#A1A1AA]">
                          {mention.kind === 'grievance' ? (
                            <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : mention.kind === 'channel' ? (
                            <Hash className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                              {mention.tag}
                            </span>
                            <span className="truncate font-medium text-zinc-900 dark:text-[#FAFAFA]">
                              {mention.label}
                            </span>
                          </div>
                          <div className="truncate text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                            {mention.description}
                          </div>
                        </div>
                      </div>

                      <span className="shrink-0 rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500 dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#A1A1AA]">
                        {mention.badge}
                      </span>
                    </button>
                  </li>
                );
              })}
        </ul>
      )}
    </motion.div>
  );
}
