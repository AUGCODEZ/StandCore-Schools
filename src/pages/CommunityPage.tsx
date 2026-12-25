import { useCallback, useEffect, useMemo, useState, type MouseEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Hash,
  Lock,
  MessageSquare,
  MessageSquarePlus,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Settings2,
  Shield,
  Timer,
  Unlock,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspaceIdentity } from '../hooks/useWorkspaceIdentity';
import { trackAnalyticsEvent } from '../lib/analyticsTracker';
import { cn } from '../lib/cn';
import { tabContentVariants } from '../lib/motion';
import {
  GUEST_READONLY_NOTICE,
  GUEST_SAMPLE_CHANNELS,
  GUEST_SAMPLE_REPLIES_BY_THREAD,
  GUEST_SAMPLE_THREADS,
} from '../lib/guestDemoData';
import {
  canModerateCommunity,
  formatCommunityRoleLabel,
  listChannelsBySchool,
  listThreadsByChannel,
  moderateThread,
  reorderChannel,
  sortCommunityThreads,
  subscribeToSchoolCommunity,
  toggleThreadSupport,
  type CommunityThreadWithSupport,
} from '../services';
import type { CommunityChannel } from '../types/database';
import { CommunityChannelModal } from '../components/community/CommunityChannelModal';
import { CommunityNewPostModal } from '../components/community/CommunityNewPostModal';
import { CommunityThreadView } from '../components/community/CommunityThreadView';
import { consumeCommunityNewPostIntent } from '../components/layout/MobileBottomNav';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { EmptyModuleState } from '../components/ui/EmptyModuleState';
import {
  CommunityChannelListSkeleton,
  CommunityFeedSkeleton,
} from '../components/ui/Skeleton';

const FALLBACK_DEFAULT_CHANNELS: ReadonlyArray<{
  id: string;
  slug: string;
  name: string;
  description: string;
  category: string;
}> = [
  {
    id: 'general',
    slug: 'general',
    name: 'general',
    description: 'School-wide announcements & chat',
    category: 'Campus',
  },
  {
    id: 'academics',
    slug: 'academics',
    name: 'academics',
    description: 'Study groups & coursework',
    category: 'Campus',
  },
  {
    id: 'suggestions',
    slug: 'suggestions',
    name: 'suggestions',
    description: 'Campus feedback',
    category: 'Campus',
  },
  {
    id: 'clubs',
    slug: 'clubs',
    name: 'clubs',
    description: 'Student clubs & activities',
    category: 'Classes & Clubs',
  },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'SC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatThreadTime(isoString: string): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

function formatSlowMode(seconds: number): string {
  if (seconds <= 0) return '';
  if (seconds < 60) return `${seconds}s slow mode`;
  const mins = Math.round(seconds / 60);
  return `${mins}m slow mode`;
}

export function CommunityPage() {
  const { school, profile } = useAuth();
  const {
    activeRole,
    permissions,
    canMutateRealData,
    isPreviewActive,
    isGuestMode,
  } = useWorkspaceIdentity();

  const [channels, setChannels] = useState<CommunityChannel[]>([]);
  const [selectedChannelId, setSelectedChannelId] = useState<string>('');
  const [threads, setThreads] = useState<CommunityThreadWithSupport[]>([]);
  const [isLoadingChannels, setIsLoadingChannels] = useState(false);
  const [isLoadingThreads, setIsLoadingThreads] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [isNewPostOpen, setIsNewPostOpen] = useState(false);
  const [isChannelModalOpen, setIsChannelModalOpen] = useState(false);
  const [editingChannel, setEditingChannel] = useState<CommunityChannel | null>(
    null,
  );
  const [activeThread, setActiveThread] =
    useState<CommunityThreadWithSupport | null>(null);
  const [busySupportId, setBusySupportId] = useState<string | null>(null);
  const [replyRealtimeRevision, setReplyRealtimeRevision] = useState(0);

  const canModerate = canModerateCommunity(activeRole, permissions.isSuperAdmin);

  const loadChannels = useCallback(async () => {
    if (isGuestMode) {
      setChannels(GUEST_SAMPLE_CHANNELS);
      setSelectedChannelId((prev) =>
        GUEST_SAMPLE_CHANNELS.some((c) => c.id === prev)
          ? prev
          : (GUEST_SAMPLE_CHANNELS[0]?.id ?? ''),
      );
      return;
    }
    if (!canMutateRealData || !school?.id) {
      setChannels([]);
      return;
    }

    setIsLoadingChannels(true);
    const result = await listChannelsBySchool(school.id);
    setIsLoadingChannels(false);

    if (result.error) {
      setErrorMessage(result.error.message);
      return;
    }

    setChannels(result.data);
    setSelectedChannelId((prev) =>
      result.data.some((c) => c.id === prev)
        ? prev
        : (result.data[0]?.id ?? ''),
    );
  }, [canMutateRealData, isGuestMode, school?.id]);

  const loadThreads = useCallback(async () => {
    if (isGuestMode) {
      setErrorMessage(null);
      setThreads(
        sortCommunityThreads(
          GUEST_SAMPLE_THREADS.filter((t) => t.channel_id === selectedChannelId),
        ),
      );
      return;
    }
    if (!canMutateRealData || !school?.id || !selectedChannelId) {
      setThreads([]);
      return;
    }

    setIsLoadingThreads(true);
    setErrorMessage(null);
    const result = await listThreadsByChannel(school.id, selectedChannelId);
    setIsLoadingThreads(false);

    if (result.error) {
      setErrorMessage(result.error.message);
      return;
    }

    setThreads(result.data);
  }, [canMutateRealData, isGuestMode, school?.id, selectedChannelId]);

  useEffect(() => {
    void loadChannels();
  }, [loadChannels]);

  useEffect(() => {
    void loadThreads();
  }, [loadThreads]);

  // Realtime subscription filtered strictly by school_id.
  useEffect(() => {
    if (!canMutateRealData || !school?.id) return;

    return subscribeToSchoolCommunity(school.id, {
      onChannelsChanged: () => {
        void loadChannels();
      },
      onThreadInsert: (inserted) => {
        if (inserted.channel_id !== selectedChannelId) return;
        setThreads((prev) => {
          if (prev.some((t) => t.id === inserted.id)) return prev;
          return sortCommunityThreads([{ ...inserted, has_supported: false }, ...prev]);
        });
      },
      onThreadUpdate: (updated) => {
        setThreads((prev) =>
          sortCommunityThreads(
            prev.map((item) =>
              item.id === updated.id
                ? { ...updated, has_supported: item.has_supported }
                : item,
            ),
          ),
        );
        setActiveThread((prev) =>
          prev && prev.id === updated.id
            ? { ...updated, has_supported: prev.has_supported }
            : prev,
        );
      },
      onThreadDelete: (deletedId) => {
        setThreads((prev) => prev.filter((item) => item.id !== deletedId));
        setActiveThread((prev) => (prev && prev.id === deletedId ? null : prev));
      },
      onReplyInsert: (reply) => {
        if (activeThread && reply.thread_id === activeThread.id) {
          setReplyRealtimeRevision((r) => r + 1);
        }
      },
      onReplyUpdate: (reply) => {
        if (activeThread && reply.thread_id === activeThread.id) {
          setReplyRealtimeRevision((r) => r + 1);
        }
      },
      onReplyDelete: (_id, threadId) => {
        if (activeThread && (!threadId || threadId === activeThread.id)) {
          setReplyRealtimeRevision((r) => r + 1);
        }
      },
    });
  }, [canMutateRealData, school?.id, selectedChannelId, activeThread, loadChannels]);

  const visibleChannels = useMemo<
    Array<{
      id: string;
      slug: string;
      name: string;
      description: string | null;
      category: string;
      is_read_only: boolean;
      slow_mode_seconds: number;
      position_index: number;
      raw?: CommunityChannel;
    }>
  >(() => {
    if (channels.length > 0) {
      return channels.map((c) => ({
        id: c.id,
        slug: c.slug,
        name: c.name,
        description: c.description,
        category: c.category,
        is_read_only: c.is_read_only,
        slow_mode_seconds: c.slow_mode_seconds,
        position_index: c.position_index,
        raw: c,
      }));
    }
    return FALLBACK_DEFAULT_CHANNELS.map((c, idx) => ({
      id: c.id,
      slug: c.slug,
      name: c.name,
      description: c.description,
      category: c.category,
      is_read_only: false,
      slow_mode_seconds: 0,
      position_index: idx,
    }));
  }, [channels]);

  const groupedChannels = useMemo(() => {
    const map = new Map<string, typeof visibleChannels>();
    for (const ch of visibleChannels) {
      const cat = ch.category || 'Campus';
      const arr = map.get(cat) ?? [];
      arr.push(ch);
      map.set(cat, arr);
    }
    return Array.from(map.entries());
  }, [visibleChannels]);

  const currentChannel =
    visibleChannels.find((c) => c.id === selectedChannelId) ?? visibleChannels[0];

  const isPostDisabledForReadOnly =
    !canModerate && Boolean(currentChannel?.is_read_only);

  useEffect(() => {
    const tryOpenNewPost = () => {
      if (!canMutateRealData || isGuestMode || isPostDisabledForReadOnly) return;
      setActiveThread(null);
      setIsNewPostOpen(true);
    };

    if (consumeCommunityNewPostIntent()) {
      tryOpenNewPost();
    }

    const handleNewPostEvent = () => {
      consumeCommunityNewPostIntent();
      tryOpenNewPost();
    };
    window.addEventListener('standcore:new-post', handleNewPostEvent);
    return () => window.removeEventListener('standcore:new-post', handleNewPostEvent);
  }, [canMutateRealData, isGuestMode, isPostDisabledForReadOnly]);

  const handleSupportClick = async (
    event: MouseEvent<HTMLButtonElement>,
    thread: CommunityThreadWithSupport,
  ) => {
    event.stopPropagation();
    if (!canMutateRealData || busySupportId === thread.id) return;

    setBusySupportId(thread.id);
    setErrorMessage(null);
    const result = await toggleThreadSupport(thread.id, thread.school_id);
    setBusySupportId(null);

    if (result.error) {
      setErrorMessage(result.error.message);
      return;
    }

    setThreads((prev) =>
      sortCommunityThreads(
        prev.map((item) =>
          item.id === thread.id
            ? {
                ...item,
                has_supported: result.data.supported,
                support_count: result.data.supportCount,
              }
            : item,
        ),
      ),
    );

    void trackAnalyticsEvent({
      eventType: 'support_toggled',
      routePath: '/community',
      isSuperAdmin: Boolean(permissions.isSuperAdmin),
    });
  };

  const handleQuickModerate = async (
    event: MouseEvent<HTMLButtonElement>,
    thread: CommunityThreadWithSupport,
    updates: { is_pinned?: boolean; is_locked?: boolean; is_hidden?: boolean },
  ) => {
    event.stopPropagation();
    if (!canModerate || !canMutateRealData) return;
    setErrorMessage(null);

    const result = await moderateThread(thread.id, updates);
    if (result.error) {
      setErrorMessage(result.error.message);
      return;
    }

    setThreads((prev) =>
      sortCommunityThreads(
        prev.map((item) =>
          item.id === thread.id
            ? { ...result.data, has_supported: item.has_supported }
            : item,
        ),
      ),
    );
  };

  const handleReorder = async (
    event: MouseEvent<HTMLButtonElement>,
    channelId: string,
    direction: 'up' | 'down',
  ) => {
    event.stopPropagation();
    if (!canModerate || !canMutateRealData) return;
    const res = await reorderChannel(channels, channelId, direction);
    if (res.error) {
      setErrorMessage(res.error.message);
      return;
    }
    void loadChannels();
  };

  const handleCreated = (created: CommunityThreadWithSupport) => {
    if (created.channel_id !== selectedChannelId) {
      setSelectedChannelId(created.channel_id);
    } else {
      setThreads((prev) => {
        if (prev.some((t) => t.id === created.id)) return prev;
        return sortCommunityThreads([created, ...prev]);
      });
    }
    setActiveThread(created);

    void trackAnalyticsEvent({
      eventType: 'community_thread_created',
      routePath: '/community',
      isSuperAdmin: Boolean(permissions.isSuperAdmin),
    });
  };

  const handleThreadUpdated = (updated: CommunityThreadWithSupport) => {
    setThreads((prev) =>
      sortCommunityThreads(
        prev.map((item) => (item.id === updated.id ? updated : item)),
      ),
    );
    setActiveThread(updated);
  };

  const handleThreadDeleted = (threadId: string) => {
    setThreads((prev) => prev.filter((item) => item.id !== threadId));
    setActiveThread(null);
  };

  // Dedicated Full-Card Thread Screen when a thread card is open
  if (activeThread) {
    return (
      <CommunityThreadView
        thread={activeThread}
        channelSlug={currentChannel?.slug ?? 'general'}
        currentUserId={profile?.id ?? null}
        canModerate={canModerate}
        canMutateRealData={canMutateRealData}
        isSuperAdmin={permissions.isSuperAdmin}
        isGuestMode={isGuestMode}
        guestReplies={
          isGuestMode
            ? (GUEST_SAMPLE_REPLIES_BY_THREAD[activeThread.id] ?? [])
            : undefined
        }
        realtimeRevision={replyRealtimeRevision}
        onBack={() => setActiveThread(null)}
        onThreadUpdated={handleThreadUpdated}
        onThreadDeleted={handleThreadDeleted}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
            School Community
          </h2>
          <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
            Campus channels for students, faculty, classes, and clubs.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadThreads()}
            isLoading={isLoadingThreads || isLoadingChannels}
            disabled={!canMutateRealData}
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            Refresh
          </Button>
          <Button
            onClick={() => setIsNewPostOpen(true)}
            disabled={!canMutateRealData || channels.length === 0 || isPostDisabledForReadOnly}
            title={
              isPostDisabledForReadOnly
                ? 'Staff-only announcements channel'
                : canMutateRealData
                  ? `Publish a thread in #${currentChannel?.name ?? 'general'}`
                  : 'Sign in with a verified school account to post'
            }
          >
            <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
            New Post
          </Button>
        </div>
      </div>

      {isGuestMode && (
        <p className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
          {GUEST_READONLY_NOTICE}
        </p>
      )}

      {errorMessage && (
        <p
          role="alert"
          className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
        >
          {errorMessage}
        </p>
      )}

      {/* 2-Pane Channel Workspace: Left Sidebar + Responsive 2-Column Card Grid */}
      <div className="grid grid-cols-1 overflow-hidden rounded-xl border border-zinc-200 bg-white lg:min-h-[580px] lg:grid-cols-12 dark:border-white/10 dark:bg-[#111113]">
        {/* Left Channel Sidebar */}
        <aside className="flex flex-col border-b border-zinc-200 lg:col-span-3 lg:border-r lg:border-b-0 dark:border-white/10">
          <div className="flex items-center justify-between border-b border-zinc-200 px-3.5 py-3 dark:border-white/10">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              Channels
            </span>
            {canModerate && (
              <button
                type="button"
                disabled={!canMutateRealData}
                onClick={() => {
                  setEditingChannel(null);
                  setIsChannelModalOpen(true);
                }}
                className="inline-flex cursor-pointer items-center gap-1 rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-emerald-600 transition-colors hover:border-emerald-500/50 hover:bg-emerald-500/10 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-[#09090B] dark:text-emerald-400"
              >
                <Plus className="h-2.5 w-2.5" aria-hidden="true" />
                <span>New Channel</span>
              </button>
            )}
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto px-2.5 py-3">
            {isLoadingChannels && channels.length === 0 ? (
              <CommunityChannelListSkeleton />
            ) : (
              groupedChannels.map(([categoryName, categoryItems]) => (
              <div key={categoryName} className="space-y-1">
                <div className="px-2 pb-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
                  {categoryName}
                </div>
                {categoryItems.map((ch, idx) => {
                  const isActive = ch.id === currentChannel?.id;
                  return (
                    <div
                      key={ch.id}
                      onClick={() => setSelectedChannelId(ch.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedChannelId(ch.id);
                        }
                      }}
                      className={cn(
                        'group flex min-h-11 w-full cursor-pointer items-center justify-between gap-1.5 rounded-lg px-2.5 py-2 text-left transition-colors lg:min-h-0',
                        isActive
                          ? 'bg-emerald-500 text-zinc-950 font-semibold shadow-xs'
                          : 'text-zinc-600 hover:bg-zinc-100 dark:text-[#A1A1AA] dark:hover:bg-white/5',
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        <Hash
                          className={cn(
                            'h-3.5 w-3.5 shrink-0',
                            isActive ? 'text-zinc-950' : 'text-zinc-400',
                          )}
                          aria-hidden="true"
                        />
                        <span className="truncate font-mono text-xs">
                          {ch.slug}
                        </span>
                        {ch.is_read_only && (
                          <span title="Staff-only announcements channel">
                            <Lock
                              className={cn(
                                'h-3 w-3 shrink-0',
                                isActive ? 'text-zinc-950' : 'text-amber-500',
                              )}
                              aria-label="Read-only"
                            />
                          </span>
                        )}
                        {ch.slow_mode_seconds > 0 && (
                          <span title={formatSlowMode(ch.slow_mode_seconds)}>
                            <Timer
                              className={cn(
                                'h-3 w-3 shrink-0',
                                isActive ? 'text-zinc-950' : 'text-cyan-500',
                              )}
                              aria-label="Slow mode active"
                            />
                          </span>
                        )}
                      </div>

                      {canModerate && ch.raw && canMutateRealData && (
                        <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                          {idx > 0 && (
                            <button
                              type="button"
                              aria-label={`Move ${ch.slug} up`}
                              onClick={(e) => void handleReorder(e, ch.id, 'up')}
                              className={cn(
                                'cursor-pointer rounded p-0.5',
                                isActive
                                  ? 'text-zinc-900 hover:bg-black/10'
                                  : 'text-zinc-400 hover:text-zinc-800 dark:hover:text-[#FAFAFA]',
                              )}
                            >
                              <ArrowUp className="h-3 w-3" aria-hidden="true" />
                            </button>
                          )}
                          {idx < categoryItems.length - 1 && (
                            <button
                              type="button"
                              aria-label={`Move ${ch.slug} down`}
                              onClick={(e) => void handleReorder(e, ch.id, 'down')}
                              className={cn(
                                'cursor-pointer rounded p-0.5',
                                isActive
                                  ? 'text-zinc-900 hover:bg-black/10'
                                  : 'text-zinc-400 hover:text-zinc-800 dark:hover:text-[#FAFAFA]',
                              )}
                            >
                              <ArrowDown className="h-3 w-3" aria-hidden="true" />
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label={`Edit ${ch.slug}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingChannel(ch.raw ?? null);
                              setIsChannelModalOpen(true);
                            }}
                            className={cn(
                              'cursor-pointer rounded p-0.5',
                              isActive
                                ? 'text-zinc-900 hover:bg-black/10'
                                : 'text-zinc-400 hover:text-emerald-500',
                            )}
                          >
                            <Settings2 className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ))
            )}
          </div>

          <div className="flex items-center gap-2 border-t border-zinc-200/80 px-3.5 py-2.5 text-[11px] text-zinc-500 dark:border-white/[0.07] dark:text-[#A1A1AA]">
            <Shield className="h-3.5 w-3.5 shrink-0 text-emerald-500" aria-hidden="true" />
            <span className="truncate">
              {isGuestMode ? 'Silverline Prestige School' : (school?.name ?? 'Campus space')}
            </span>
          </div>
        </aside>

        {/* Main Responsive Card Grid Feed */}
        <section className="flex min-w-0 flex-col lg:col-span-9">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200/80 px-5 py-3 dark:border-white/[0.07]">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-mono text-sm font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                  #{currentChannel?.slug ?? 'general'}
                </h3>
                {currentChannel?.is_read_only && (
                  <Badge variant="amber">Staff only</Badge>
                )}
                {currentChannel && currentChannel.slow_mode_seconds > 0 && (
                  <span className="rounded border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[10px] text-cyan-600 dark:text-cyan-400">
                    {formatSlowMode(currentChannel.slow_mode_seconds)}
                  </span>
                )}
              </div>
              <p className="truncate text-xs text-zinc-500 dark:text-[#A1A1AA]">
                {currentChannel?.description ?? 'Campus discussion channel'}
              </p>
            </div>

            <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
              {threads.length} {threads.length === 1 ? 'thread' : 'threads'}
            </span>
          </div>

          {isPostDisabledForReadOnly && (
            <div className="flex items-center gap-2 border-b border-amber-200/70 bg-amber-50/50 px-5 py-2 text-xs text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/5 dark:text-amber-300">
              <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                Staff-only announcements channel. You can add Support and reply inside
                unlocked posts.
              </span>
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-5">
            <AnimatePresence mode="wait">
              <motion.div
                key={currentChannel?.id ?? 'default'}
                variants={tabContentVariants}
                initial="initial"
                animate="animate"
                exit="exit"
              >
                {isPreviewActive ? (
                  <EmptyModuleState
                    icon={Users}
                    title="Authentication required"
                    description="Sign in with your school account to read and start campus discussions."
                    statusLabel="Sign in required"
                  />
                ) : isLoadingThreads && threads.length === 0 ? (
                  <CommunityFeedSkeleton />
                ) : threads.length === 0 ? (
              <EmptyModuleState
                icon={Users}
                title={`No posts in #${currentChannel?.slug ?? 'general'}`}
                description={`No threads in #${currentChannel?.slug ?? 'general'} yet. Start the first discussion with New Post.`}
                action={
                  canMutateRealData && !isPostDisabledForReadOnly ? (
                    <Button size="sm" onClick={() => setIsNewPostOpen(true)}>
                      <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
                      New Post
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                {threads.map((thread) => (
                  <article
                    key={thread.id}
                    onClick={() => setActiveThread(thread)}
                    className={cn(
                      'flex min-w-0 cursor-pointer flex-col justify-between rounded-xl border p-5 shadow-sm transition-all',
                      thread.is_hidden
                        ? 'border-rose-300/70 bg-rose-50/30 hover:border-rose-400 dark:border-rose-500/30 dark:bg-rose-500/5'
                        : thread.is_pinned
                          ? 'border-emerald-500/40 bg-emerald-50/15 hover:border-emerald-500/70 dark:border-emerald-500/35 dark:bg-zinc-900/90 dark:hover:border-emerald-500/60'
                          : 'border-zinc-200 bg-white hover:border-emerald-500/40 dark:border-white/10 dark:bg-zinc-900/80 dark:hover:border-emerald-500/40',
                    )}
                  >
                    <div className="min-w-0">
                      {/* Card Top Row: Channel Badge + Status Pills + Timestamp */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-600 dark:border-white/10 dark:bg-zinc-950 dark:text-zinc-300">
                            <Hash className="h-2.5 w-2.5 text-emerald-500" aria-hidden="true" />
                            <span>{currentChannel?.slug ?? 'general'}</span>
                          </span>
                          {thread.is_pinned && <Badge variant="emerald">Pinned</Badge>}
                          {thread.is_locked && <Badge variant="amber">Locked</Badge>}
                          {thread.is_hidden && <Badge variant="rose">Hidden</Badge>}
                        </div>

                        <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500">
                          {formatThreadTime(thread.created_at)}
                        </span>
                      </div>

                      {/* Middle: Bold 2-Line Title + Clean 3-Line Preview with Word Wrapping */}
                      <h4 className="mt-3 line-clamp-2 text-lg font-semibold leading-snug text-zinc-900 break-words [overflow-wrap:anywhere] dark:text-[#FAFAFA]">
                        {thread.title}
                      </h4>
                      <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-zinc-600 break-words [overflow-wrap:anywhere] dark:text-zinc-400">
                        {thread.body}
                      </p>
                    </div>

                    {/* Card Footer Bar: Author Identity on Left, Support & Replies on Right */}
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 pt-3.5 dark:border-white/10">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-zinc-200 bg-zinc-50 font-mono text-[10px] font-semibold text-zinc-700 dark:border-white/10 dark:bg-zinc-950 dark:text-zinc-300">
                          {getInitials(thread.author_name)}
                        </span>
                        <span className="truncate text-xs font-medium text-zinc-900 dark:text-[#FAFAFA]">
                          {thread.author_name}
                        </span>
                        <Badge
                          variant={
                            thread.author_role === 'principal' ||
                            thread.author_role === 'teacher'
                              ? 'emerald'
                              : 'neutral'
                          }
                        >
                          {formatCommunityRoleLabel(thread.author_role)} &middot;{' '}
                          {thread.author_school_user_id}
                        </Badge>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {canModerate && (
                          <div className="flex items-center gap-1 border-r border-zinc-200 pr-2 dark:border-white/10">
                            <button
                              type="button"
                              onClick={(e) =>
                                void handleQuickModerate(e, thread, {
                                  is_pinned: !thread.is_pinned,
                                })
                              }
                              title={thread.is_pinned ? 'Unpin thread' : 'Pin thread'}
                              className="inline-flex cursor-pointer items-center rounded p-1 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-white/10 dark:hover:text-[#FAFAFA]"
                            >
                              {thread.is_pinned ? (
                                <PinOff className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={(e) =>
                                void handleQuickModerate(e, thread, {
                                  is_locked: !thread.is_locked,
                                })
                              }
                              title={thread.is_locked ? 'Unlock thread' : 'Lock thread'}
                              className="inline-flex cursor-pointer items-center rounded p-1 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-white/10 dark:hover:text-[#FAFAFA]"
                            >
                              {thread.is_locked ? (
                                <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={(e) =>
                                void handleQuickModerate(e, thread, {
                                  is_hidden: !thread.is_hidden,
                                })
                              }
                              title={thread.is_hidden ? 'Restore thread' : 'Hide thread'}
                              className="inline-flex cursor-pointer items-center rounded p-1 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-white/10 dark:hover:text-[#FAFAFA]"
                            >
                              {thread.is_hidden ? (
                                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={(e) => void handleSupportClick(e, thread)}
                          disabled={!canMutateRealData || busySupportId === thread.id}
                          className={cn(
                            'inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-md border px-2.5 py-1 font-mono text-[11px] font-medium transition-colors lg:min-h-0',
                            thread.has_supported
                              ? 'border-emerald-500 bg-emerald-500 text-zinc-950'
                              : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300',
                          )}
                        >
                          <ArrowUp className="h-3 w-3" aria-hidden="true" />
                          <span>Support</span>
                          <span>{thread.support_count}</span>
                        </button>

                        <span className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-zinc-50 px-2 py-1 font-mono text-[11px] text-zinc-600 dark:border-white/10 dark:bg-zinc-950 dark:text-zinc-400">
                          <MessageSquare className="h-3 w-3" aria-hidden="true" />
                          <span>{thread.reply_count}</span>
                        </span>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
              </motion.div>
            </AnimatePresence>
          </div>
        </section>
      </div>

      <CommunityChannelModal
        isOpen={isChannelModalOpen}
        schoolId={school?.id ?? ''}
        editingChannel={editingChannel}
        canMutateRealData={canMutateRealData}
        onClose={() => {
          setIsChannelModalOpen(false);
          setEditingChannel(null);
        }}
        onSaved={(saved) => {
          setChannels((prev) => {
            const exists = prev.some((c) => c.id === saved.id);
            return (
              exists ? prev.map((c) => (c.id === saved.id ? saved : c)) : [...prev, saved]
            ).sort((a, b) => a.position_index - b.position_index);
          });
          setSelectedChannelId(saved.id);
        }}
      />

      <CommunityNewPostModal
        isOpen={isNewPostOpen}
        channels={channels}
        defaultChannelId={selectedChannelId}
        schoolId={school?.id ?? ''}
        canModerate={canModerate}
        canMutateRealData={canMutateRealData}
        onClose={() => setIsNewPostOpen(false)}
        onCreated={handleCreated}
      />
    </div>
  );
}
