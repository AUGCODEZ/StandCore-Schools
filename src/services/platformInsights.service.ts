import type {
  AnalyticsTimeframeDays,
  PlatformInsightsSummary,
  PlatformSchoolActivityPayload,
} from '../types/database';
import { requireSupabaseClient } from './base';

export type PlatformInsightsConnectionStatus =
  | 'connected'
  | 'reconnecting'
  | 'disconnected';

export const PLATFORM_INSIGHTS_CHANNEL = 'platform-insights:updates';
export const PLATFORM_INSIGHTS_EVENT = 'analytics_ingested';

export function mapRealtimeChannelStatus(
  status: string,
): PlatformInsightsConnectionStatus {
  switch (status) {
    case 'SUBSCRIBED':
      return 'connected';
    case 'TIMED_OUT':
    case 'CHANNEL_ERROR':
      return 'reconnecting';
    case 'CLOSED':
    default:
      return 'disconnected';
  }
}

export async function fetchPlatformInsightsSummary(
  daysBack: AnalyticsTimeframeDays = 7,
): Promise<PlatformInsightsSummary> {
  const client = requireSupabaseClient();
  if (client.error) {
    throw new Error(client.error.message);
  }

  const { data, error } = await client.data.rpc(
    'get_platform_insights_summary',
    { days_back: daysBack },
  );

  if (error) {
    throw new Error(error.message || 'Unable to load platform insights summary.');
  }
  if (!data) {
    throw new Error('Platform insights summary returned an empty response.');
  }

  return data as PlatformInsightsSummary;
}

export async function fetchPlatformSchoolActivity(
  daysBack: AnalyticsTimeframeDays = 7,
): Promise<PlatformSchoolActivityPayload> {
  const client = requireSupabaseClient();
  if (client.error) {
    throw new Error(client.error.message);
  }

  const { data, error } = await client.data.rpc(
    'get_platform_school_activity',
    { days_back: daysBack },
  );

  if (error) {
    throw new Error(error.message || 'Unable to load school activity telemetry.');
  }
  if (!data) {
    throw new Error('School activity telemetry returned an empty response.');
  }

  return data as PlatformSchoolActivityPayload;
}

export interface SubscribeToPlatformInsightsParams {
  onSignal: (payload: { ts?: string }) => void;
  onStatusChange?: (status: PlatformInsightsConnectionStatus) => void;
}

/**
 * Subscribes to the sanitized broadcast channel emitted by ingest-analytics.
 * Does not subscribe directly to database rows via postgres_changes.
 */
export function subscribeToPlatformInsightsUpdates({
  onSignal,
  onStatusChange,
}: SubscribeToPlatformInsightsParams): () => void {
  const client = requireSupabaseClient();
  if (client.error) {
    onStatusChange?.('disconnected');
    return () => {};
  }

  const channel = client.data
    .channel(PLATFORM_INSIGHTS_CHANNEL)
    .on('broadcast', { event: PLATFORM_INSIGHTS_EVENT }, (message) => {
      const payload =
        message && typeof message === 'object' && 'payload' in message
          ? (message.payload as { ts?: string } | undefined)
          : undefined;
      onSignal(payload ?? {});
    })
    .subscribe((status) => {
      onStatusChange?.(mapRealtimeChannelStatus(status));
    });

  return () => {
    void client.data.removeChannel(channel);
  };
}
