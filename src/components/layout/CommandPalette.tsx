import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowRight,
  Check,
  Compass,
  FileText,
  GraduationCap,
  Laptop,
  MessageSquarePlus,
  Moon,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sun,
  BookOpen,
} from 'lucide-react';
import { getNavigationForPermissions, ROLE_META } from '../../config/navigation';
import { canAccessRoute } from '../../config/permissions';
import { useGuestMode, type GuestPreviewRole } from '../../context/GuestModeContext';
import { useTheme } from '../../context/ThemeContext';
import { toast } from '../../context/ToastContext';
import { useWorkspaceIdentity } from '../../hooks/useWorkspaceIdentity';
import { cn } from '../../lib/cn';
import { modalBackdropVariants, modalContentVariants } from '../../lib/motion';
import { triggerNewGrievance, triggerWeeklyDigest } from '../../lib/workspaceIntents';
import type { NavRouteId } from '../../types/dashboard';
import { triggerCommunityNewPost } from './MobileBottomNav';

export type CommandPaletteGroup =
  | 'Pages'
  | 'Quick Actions'
  | 'Appearance'
  | 'Guest Role';

export interface CommandPaletteItem {
  id: string;
  group: CommandPaletteGroup;
  label: string;
  subtitle: string;
  keywords?: string;
  badge?: string;
  onSelect: () => void;
}

const GROUP_ORDER: readonly CommandPaletteGroup[] = [
  'Quick Actions',
  'Pages',
  'Guest Role',
  'Appearance',
];

export function filterCommandPaletteItems(
  items: readonly CommandPaletteItem[],
  rawQuery: string,
): CommandPaletteItem[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [...items];

  return items.filter((item) => {
    const haystack = `${item.label} ${item.subtitle} ${item.group} ${item.keywords ?? ''}`.toLowerCase();
    return haystack.includes(q);
  });
}

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  activeRoute: NavRouteId;
  onNavigate: (route: NavRouteId) => void;
}

export function CommandPalette({
  isOpen,
  onClose,
  activeRoute,
  onNavigate,
}: CommandPaletteProps) {
  const { activeRole, permissions, isGuestMode, canMutateRealData } =
    useWorkspaceIdentity();
  const { theme, setTheme } = useTheme();
  const { guestPreviewRole, setGuestPreviewRole } = useGuestMode();
  const prefersReducedMotion = useReducedMotion();

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const items = useMemo<CommandPaletteItem[]>(() => {
    const list: CommandPaletteItem[] = [];
    const navItems = getNavigationForPermissions(permissions);

    if (canAccessRoute('community', permissions)) {
      list.push({
        id: 'action-new-post',
        group: 'Quick Actions',
        label: 'New Community Post',
        subtitle: isGuestMode
          ? 'Open School Community channels (read-only preview)'
          : 'Start a new campus discussion thread',
        keywords: 'thread write compose community',
        onSelect: () => {
          if (canMutateRealData && !isGuestMode) {
            triggerCommunityNewPost();
          } else if (isGuestMode) {
            toast.info('Preview mode', 'Sign in with a verified school account to post.');
          }
          onNavigate('community');
        },
      });
    }

    if (canAccessRoute('grievances', permissions)) {
      list.push({
        id: 'action-new-grievance',
        group: 'Quick Actions',
        label: 'Submit New Grievance',
        subtitle: isGuestMode
          ? 'Inspect confidential grievance workflow'
          : 'File a private or anonymous student concern',
        keywords: 'report support issue confidential',
        onSelect: () => {
          if (canMutateRealData && !isGuestMode) {
            triggerNewGrievance();
          } else if (isGuestMode) {
            toast.info('Preview mode', 'Sign in with a verified school account to submit.');
          }
          onNavigate('grievances');
        },
      });
    }

    if (activeRole === 'administrator' || activeRole === 'principal') {
      list.push({
        id: 'action-weekly-digest',
        group: 'Quick Actions',
        label: 'Export Weekly Digest',
        subtitle: 'Open print-ready 7-day campus summary & PDF view',
        keywords: 'pdf print report summary weekly',
        onSelect: () => {
          triggerWeeklyDigest();
          onNavigate('dashboard');
        },
      });
    }

    for (const nav of navItems) {
      list.push({
        id: `page-${nav.id}`,
        group: 'Pages',
        label: nav.label,
        subtitle: nav.description,
        badge: activeRoute === nav.id ? 'Current' : undefined,
        keywords: `${nav.path} navigate go`,
        onSelect: () => {
          onNavigate(nav.id);
        },
      });
    }

    if (isGuestMode) {
      const roles: Array<{ id: GuestPreviewRole; label: string; desc: string }> = [
        { id: 'student', label: 'Switch Guest View: Student', desc: 'Student portal, polls & community' },
        { id: 'teacher', label: 'Switch Guest View: Teacher', desc: 'Includes class notes & support sessions' },
        { id: 'principal', label: 'Switch Guest View: Principal', desc: 'Includes campus insights & directory' },
      ];
      for (const r of roles) {
        list.push({
          id: `guest-role-${r.id}`,
          group: 'Guest Role',
          label: r.label,
          subtitle: r.desc,
          badge: guestPreviewRole === r.id ? 'Active' : undefined,
          keywords: `role switch preview ${r.id}`,
          onSelect: () => {
            setGuestPreviewRole(r.id);
            toast.info(`Viewing as ${ROLE_META[r.id].shortLabel}`);
          },
        });
      }
    }

    const themes: Array<{
      id: 'light' | 'dark' | 'system';
      label: string;
      subtitle: string;
    }> = [
      { id: 'light', label: 'Theme: Light', subtitle: 'Crisp high-contrast daylight workspace' },
      { id: 'dark', label: 'Theme: Dark', subtitle: 'Restrained obsidian workspace' },
      { id: 'system', label: 'Theme: System', subtitle: 'Match your device appearance' },
    ];
    for (const t of themes) {
      list.push({
        id: `theme-${t.id}`,
        group: 'Appearance',
        label: t.label,
        subtitle: t.subtitle,
        badge: theme === t.id ? 'Active' : undefined,
        keywords: `appearance color mode ${t.id}`,
        onSelect: () => {
          setTheme(t.id);
          toast.success(`Appearance set to ${t.id}`);
        },
      });
    }

    return list;
  }, [
    activeRole,
    activeRoute,
    canMutateRealData,
    guestPreviewRole,
    isGuestMode,
    onNavigate,
    permissions,
    setGuestPreviewRole,
    setTheme,
    theme,
  ]);

  const filteredItems = useMemo(
    () => filterCommandPaletteItems(items, query),
    [items, query],
  );

  const groupedSections = useMemo(() => {
    const sections: Array<{ group: CommandPaletteGroup; entries: Array<{ item: CommandPaletteItem; flatIndex: number }> }> = [];
    let flatIndex = 0;

    for (const group of GROUP_ORDER) {
      const groupItems = filteredItems.filter((item) => item.group === group);
      if (groupItems.length === 0) continue;
      sections.push({
        group,
        entries: groupItems.map((item) => {
          const entry = { item, flatIndex };
          flatIndex += 1;
          return entry;
        }),
      });
    }

    return sections;
  }, [filteredItems]);

  const orderedItems = useMemo(
    () => groupedSections.flatMap((section) => section.entries.map((entry) => entry.item)),
    [groupedSections],
  );

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setSelectedIndex(0);
    const frameId = globalThis.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => globalThis.cancelAnimationFrame(frameId);
  }, [isOpen]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (orderedItems.length === 0) return;

      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % orderedItems.length);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setSelectedIndex((prev) =>
          prev === 0 ? orderedItems.length - 1 : prev - 1,
        );
      } else if (event.key === 'Enter') {
        event.preventDefault();
        const chosen = orderedItems[selectedIndex] ?? orderedItems[0];
        if (chosen) {
          chosen.onSelect();
          onClose();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, orderedItems, selectedIndex]);

  const renderLeadingIcon = (item: CommandPaletteItem) => {
    if (item.id === 'action-new-post') return MessageSquarePlus;
    if (item.id === 'action-new-grievance') return ShieldAlert;
    if (item.id === 'action-weekly-digest') return FileText;
    if (item.id === 'theme-light') return Sun;
    if (item.id === 'theme-dark') return Moon;
    if (item.id === 'theme-system') return Laptop;
    if (item.id === 'guest-role-student') return GraduationCap;
    if (item.id === 'guest-role-teacher') return BookOpen;
    if (item.id === 'guest-role-principal') return ShieldCheck;
    return Compass;
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Command palette"
          className="fixed inset-0 z-50 flex items-start justify-center px-3 pt-[calc(1rem+env(safe-area-inset-top))] sm:pt-[14vh]"
        >
          <motion.div
            aria-hidden="true"
            variants={prefersReducedMotion ? undefined : modalBackdropVariants}
            initial={prefersReducedMotion ? undefined : 'hidden'}
            animate={prefersReducedMotion ? undefined : 'visible'}
            exit={prefersReducedMotion ? undefined : 'exit'}
            onClick={onClose}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
          />

          <motion.div
            variants={prefersReducedMotion ? undefined : modalContentVariants}
            initial={prefersReducedMotion ? undefined : 'hidden'}
            animate={prefersReducedMotion ? undefined : 'visible'}
            exit={prefersReducedMotion ? undefined : 'exit'}
            className="relative z-10 flex max-h-[80dvh] w-full max-w-[540px] flex-col overflow-hidden rounded-2xl border border-zinc-200/90 bg-white/95 shadow-2xl backdrop-blur-md dark:border-white/[0.1] dark:bg-[#111113]/95 dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06),0_28px_60px_-15px_rgba(0,0,0,0.8)]"
          >
            <div className="flex items-center gap-2.5 border-b border-zinc-200/80 px-3.5 py-2.5 dark:border-white/[0.08]">
              <Search
                className="h-4 w-4 shrink-0 text-zinc-400 dark:text-zinc-500"
                aria-hidden="true"
              />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Type a command or jump to a page…"
                aria-label="Filter commands and pages"
                className="h-7 w-full bg-transparent text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-[#FAFAFA] dark:placeholder:text-zinc-500"
              />
              <kbd className="hidden shrink-0 rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500 sm:inline dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-zinc-400">
                ESC
              </kbd>
            </div>

            <div className="flex-1 overflow-y-auto p-1.5">
              {groupedSections.length === 0 ? (
                <p className="px-3 py-8 text-center text-xs text-zinc-500 dark:text-[#A1A1AA]">
                  No commands match &ldquo;{query}&rdquo;.
                </p>
              ) : (
                <div className="space-y-2.5 py-1">
                  {groupedSections.map((section) => (
                    <div key={section.group}>
                      <div className="px-2.5 pb-1 text-[10px] font-medium uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                        {section.group}
                      </div>
                      <ul className="space-y-0.5">
                        {section.entries.map(({ item, flatIndex }) => {
                          const isSelected = flatIndex === selectedIndex;
                          const Icon = renderLeadingIcon(item);
                          return (
                            <li key={item.id}>
                              <button
                                type="button"
                                onMouseEnter={() => setSelectedIndex(flatIndex)}
                                onClick={() => {
                                  item.onSelect();
                                  onClose();
                                }}
                                className={cn(
                                  'flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left transition-colors lg:min-h-0 lg:py-2',
                                  isSelected
                                    ? 'bg-zinc-100 text-zinc-900 dark:bg-white/[0.08] dark:text-[#FAFAFA]'
                                    : 'text-zinc-700 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-white/[0.04]',
                                )}
                              >
                                <div className="flex min-w-0 items-center gap-2.5">
                                  <Icon
                                    className={cn(
                                      'h-4 w-4 shrink-0',
                                      isSelected
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : 'text-zinc-400 dark:text-zinc-500',
                                    )}
                                    aria-hidden="true"
                                  />
                                  <div className="min-w-0">
                                    <div className="truncate text-xs font-medium">
                                      {item.label}
                                    </div>
                                    <div className="truncate text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                                      {item.subtitle}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex shrink-0 items-center gap-2">
                                  {item.badge && (
                                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                                      <Check className="h-2.5 w-2.5" aria-hidden="true" />
                                      {item.badge}
                                    </span>
                                  )}
                                  {isSelected && (
                                    <ArrowRight
                                      className="h-3.5 w-3.5 text-zinc-400 dark:text-zinc-400"
                                      aria-hidden="true"
                                    />
                                  )}
                                </div>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="hidden items-center justify-between border-t border-zinc-200/80 px-3.5 py-2 text-[11px] text-zinc-500 sm:flex dark:border-white/[0.07] dark:text-[#A1A1AA]">
              <span>{ROLE_META[activeRole].label} workspace</span>
              <div className="flex items-center gap-3 font-mono text-[10px]">
                <span>&uarr;&darr; navigate</span>
                <span>&crarr; select</span>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
