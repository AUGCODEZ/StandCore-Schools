import { useState } from 'react';
import { Hash, MessageSquarePlus, Shield, Users } from 'lucide-react';
import { cn } from '../lib/cn';
import { Button } from '../components/ui/Button';
import { EmptyModuleState } from '../components/ui/EmptyModuleState';

const CHANNELS = [
  { id: 'general', name: 'general', topic: 'School-wide announcements & chat' },
  { id: 'academics', name: 'academics', topic: 'Study groups & coursework' },
  { id: 'clubs', name: 'clubs', topic: 'Student clubs & activities' },
  { id: 'suggestions', name: 'suggestions', topic: 'Campus feedback' },
] as const;

export function CommunityPage() {
  const [selectedChannel, setSelectedChannel] = useState<string>(CHANNELS[0].id);
  const currentChannel =
    CHANNELS.find((c) => c.id === selectedChannel) ?? CHANNELS[0];

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-[#FAFAFA]">
            School Community
          </h2>
          <p className="text-xs text-zinc-500 dark:text-[#A1A1AA]">
            Campus channels for students, faculty, and clubs.
          </p>
        </div>

        <Button disabled title="Community posting opens in next milestone">
          <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
          New Post
        </Button>
      </div>

      <div className="grid grid-cols-1 overflow-hidden rounded-md border border-zinc-200 bg-white lg:grid-cols-12 dark:border-[#27272A] dark:bg-[#111113]">
        {/* Channels Rail */}
        <div className="border-b border-zinc-200 lg:col-span-4 lg:border-r lg:border-b-0 dark:border-[#27272A]">
          <div className="border-b border-zinc-200 px-3.5 py-2.5 font-mono text-[10px] uppercase tracking-wider text-zinc-400 dark:border-[#27272A] dark:text-zinc-500">
            Channels
          </div>
          <div className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
            {CHANNELS.map((channel) => {
              const isActive = channel.id === selectedChannel;
              return (
                <button
                  key={channel.id}
                  type="button"
                  onClick={() => setSelectedChannel(channel.id)}
                  className={cn(
                    'flex w-full cursor-pointer items-start gap-2.5 px-3.5 py-2.5 text-left transition-colors',
                    isActive
                      ? 'bg-zinc-100 dark:bg-[#18181B]'
                      : 'hover:bg-zinc-50 dark:hover:bg-[#18181B]/60',
                  )}
                >
                  <Hash
                    className={cn(
                      'mt-0.5 h-3.5 w-3.5 shrink-0',
                      isActive ? 'text-emerald-500' : 'text-zinc-400',
                    )}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-medium text-zinc-900 dark:text-[#FAFAFA]">
                      {channel.name}
                    </div>
                    <div className="truncate text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                      {channel.topic}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2 border-t border-zinc-200 px-3.5 py-2.5 text-[11px] text-zinc-500 dark:border-[#27272A] dark:text-[#A1A1AA]">
            <Shield className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
            <span>Isolated per school</span>
          </div>
        </div>

        {/* Thread Canvas */}
        <div className="lg:col-span-8">
          <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-2.5 dark:border-[#27272A]">
            <div>
              <h3 className="font-mono text-xs font-semibold text-zinc-900 dark:text-[#FAFAFA]">
                #{currentChannel.name}
              </h3>
              <p className="text-[11px] text-zinc-500 dark:text-[#A1A1AA]">
                {currentChannel.topic}
              </p>
            </div>
            <span className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500">
              0 threads
            </span>
          </div>

          <div className="p-4">
            <EmptyModuleState
              icon={Users}
              title={`No posts in #${currentChannel.name}`}
              description="Channel threads will appear here once Community tables are added."
            />
          </div>
        </div>
      </div>
    </div>
  );
}
