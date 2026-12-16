import {
  ANALYTICS_ALLOWED_EVENT_TYPES,
  buildSanitizedAnalyticsPayload,
  detectDeviceType,
  getOrRotateDailyAnalyticsSession,
  normalizeAnalyticsRoutePath,
  RETURNING_BROWSER_STORAGE_KEY,
  type SanitizedAnalyticsPayload,
  trackAnalyticsEvent,
  type TrackAnalyticsEventInput,
} from '../lib/analyticsTracker';

export {
  ANALYTICS_ALLOWED_EVENT_TYPES,
  buildSanitizedAnalyticsPayload,
  detectDeviceType,
  getOrRotateDailyAnalyticsSession,
  normalizeAnalyticsRoutePath,
  RETURNING_BROWSER_STORAGE_KEY,
  type SanitizedAnalyticsPayload,
  trackAnalyticsEvent,
  type TrackAnalyticsEventInput,
};

/**
 * Records a privacy-safe Relay AI message interaction count (never sends prompt text).
 */
export function trackRelayAiInteraction(isSuperAdmin = false): Promise<void> {
  return trackAnalyticsEvent({
    eventType: 'relay_ai_interaction',
    routePath: '/relay-ai',
    isSuperAdmin,
  });
}

/**
 * Records an aggregate grievance submission event (never sends title, description, or reporter data).
 */
export function trackGrievanceSubmitted(isSuperAdmin = false): Promise<void> {
  return trackAnalyticsEvent({
    eventType: 'grievance_submitted',
    routePath: '/grievances',
    isSuperAdmin,
  });
}

/**
 * Records a completed student or school workspace registration event (zero PII).
 */
export function trackSignupCompleted(
  routePath: string = '/register',
): Promise<void> {
  return trackAnalyticsEvent({
    eventType: 'signup_completed',
    routePath,
  });
}

/**
 * Records a completed authenticated sign-in event (Super Admin sign-ins excluded server-side).
 */
export function trackLoginCompleted(
  routePath: string = '/login',
): Promise<void> {
  return trackAnalyticsEvent({
    eventType: 'login_completed',
    routePath,
  });
}

/**
 * Records an evaluator entering read-only Guest Demo Mode.
 */
export function trackGuestDemoSession(
  routePath: string = '/dashboard',
): Promise<void> {
  return trackAnalyticsEvent({
    eventType: 'guest_demo_session',
    routePath,
  });
}
