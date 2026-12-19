import {
  getGrievanceCategoryLabel,
  getGrievanceStatusMeta,
  type GrievanceWithHistory,
} from '../services/grievances.service';
import type { GrievanceCategory, GrievanceStatus } from '../types/database';

const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;

export interface WeeklyDigestCategoryRow {
  category: GrievanceCategory;
  label: string;
  count: number;
  sharePct: number;
}

export interface WeeklyDigestOpenItem {
  id: string;
  trackingCode: string;
  title: string;
  status: GrievanceStatus;
  statusLabel: string;
  daysOpen: number;
  createdAt: string;
}

export interface WeeklyDigestReport {
  schoolName: string;
  schoolCode: string | null;
  dateRangeLabel: string;
  generatedAtLabel: string;
  windowDays: 7;
  grievancesSubmitted7d: number;
  communityPosts7d: number;
  totalSubmitted: number;
  resolvedCount: number;
  openCount: number;
  averageResolutionLabel: string;
  categories: WeeklyDigestCategoryRow[];
  oldestOpenItems: WeeklyDigestOpenItem[];
  hasGrievanceAccess: boolean;
}

export interface BuildWeeklyDigestInput {
  schoolName?: string | null;
  schoolCode?: string | null;
  grievances?: readonly GrievanceWithHistory[];
  communityPostsCount7d?: number;
  canAccessGrievances?: boolean;
  now?: Date;
}

function parseTimestampMs(value: string | null | undefined): number | null {
  if (!value || typeof value !== 'string') return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function formatDigestDateRange(endDate: Date, daysBack = 7): string {
  const safeEnd =
    endDate instanceof Date && !Number.isNaN(endDate.getTime())
      ? endDate
      : new Date();
  const safeDays = Math.max(1, Math.trunc(daysBack));
  const start = new Date(safeEnd.getTime() - safeDays * MS_PER_DAY);

  const sameYear = start.getFullYear() === safeEnd.getFullYear();
  const startLabel = start.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
  const endLabel = safeEnd.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  return `${startLabel} – ${endLabel}`;
}

export function formatDigestTimestamp(date: Date): string {
  const safeDate =
    date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  return safeDate.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatResolutionDuration(avgMs: number | null): string {
  if (avgMs === null || !Number.isFinite(avgMs) || avgMs < 0) {
    return '—';
  }
  if (avgMs < MS_PER_HOUR) {
    const minutes = Math.max(1, Math.round(avgMs / 60_000));
    return `${minutes}m`;
  }
  if (avgMs < MS_PER_DAY) {
    const hours = avgMs / MS_PER_HOUR;
    return `${hours.toFixed(1)}h`;
  }
  const days = avgMs / MS_PER_DAY;
  return `${days.toFixed(1)}d`;
}

/**
 * Pure, defensive 7-day digest aggregator for school Administrators & Principals.
 * Gracefully handles empty queues, missing/invalid dates, and restricted queues.
 */
export function buildWeeklyDigest(
  input: BuildWeeklyDigestInput,
): WeeklyDigestReport {
  const nowDate =
    input.now instanceof Date && !Number.isNaN(input.now.getTime())
      ? input.now
      : new Date();
  const nowMs = nowDate.getTime();
  const cutoffMs = nowMs - 7 * MS_PER_DAY;

  const grievances = Array.isArray(input.grievances) ? input.grievances : [];
  const communityPosts7d =
    typeof input.communityPostsCount7d === 'number' &&
    Number.isFinite(input.communityPostsCount7d)
      ? Math.max(0, Math.trunc(input.communityPostsCount7d))
      : 0;

  let grievancesSubmitted7d = 0;
  let resolvedCount = 0;
  let openCount = 0;
  let resolutionSumMs = 0;
  let resolutionSampleCount = 0;

  const categoryCounts = new Map<GrievanceCategory, number>();
  const unresolvedEntries: Array<{
    item: WeeklyDigestOpenItem;
    createdMs: number;
  }> = [];

  for (const entry of grievances) {
    if (!entry?.grievance) continue;
    const g = entry.grievance;
    const createdMs = parseTimestampMs(g.created_at);
    const inWindow =
      createdMs !== null && createdMs >= cutoffMs && createdMs <= nowMs;

    if (inWindow) {
      grievancesSubmitted7d += 1;
      categoryCounts.set(
        g.category,
        (categoryCounts.get(g.category) ?? 0) + 1,
      );
    }

    if (g.status === 'submitted' || g.status === 'in_progress') {
      openCount += 1;
      const safeCreatedMs = createdMs ?? nowMs;
      const daysOpen = Math.max(
        0,
        Math.floor((nowMs - safeCreatedMs) / MS_PER_DAY),
      );
      unresolvedEntries.push({
        createdMs: safeCreatedMs,
        item: {
          id: g.id,
          trackingCode: g.tracking_code || '—',
          title: g.title?.trim() || 'Untitled report',
          status: g.status,
          statusLabel: getGrievanceStatusMeta(g.status).label,
          daysOpen,
          createdAt: g.created_at,
        },
      });
    }

    if (g.status === 'resolved') {
      const historyList = Array.isArray(entry.history) ? entry.history : [];
      const resolvedEvent = [...historyList]
        .reverse()
        .find((h) => h.new_status === 'resolved');
      const resolvedMs =
        parseTimestampMs(resolvedEvent?.created_at) ??
        parseTimestampMs(g.updated_at) ??
        createdMs;

      if (
        resolvedMs !== null &&
        resolvedMs >= cutoffMs &&
        resolvedMs <= nowMs
      ) {
        resolvedCount += 1;
        if (createdMs !== null && resolvedMs >= createdMs) {
          resolutionSumMs += resolvedMs - createdMs;
          resolutionSampleCount += 1;
        }
      }
    }
  }

  const totalCategorized = Array.from(categoryCounts.values()).reduce(
    (sum, n) => sum + n,
    0,
  );

  const categories: WeeklyDigestCategoryRow[] = Array.from(
    categoryCounts.entries(),
  )
    .sort((a, b) => b[1] - a[1])
    .map(([category, count]) => ({
      category,
      label: getGrievanceCategoryLabel(category),
      count,
      sharePct:
        totalCategorized > 0
          ? Math.round((count / totalCategorized) * 100)
          : 0,
    }));

  const oldestOpenItems = unresolvedEntries
    .sort((a, b) => a.createdMs - b.createdMs)
    .slice(0, 5)
    .map((x) => x.item);

  const averageResolutionMs =
    resolutionSampleCount > 0 ? resolutionSumMs / resolutionSampleCount : null;

  return {
    schoolName: input.schoolName?.trim() || 'StandCore Campus',
    schoolCode: input.schoolCode?.trim() || null,
    dateRangeLabel: formatDigestDateRange(nowDate, 7),
    generatedAtLabel: formatDigestTimestamp(nowDate),
    windowDays: 7,
    grievancesSubmitted7d,
    communityPosts7d,
    totalSubmitted: grievancesSubmitted7d + communityPosts7d,
    resolvedCount,
    openCount,
    averageResolutionLabel: formatResolutionDuration(averageResolutionMs),
    categories,
    oldestOpenItems,
    hasGrievanceAccess: Boolean(input.canAccessGrievances),
  };
}
