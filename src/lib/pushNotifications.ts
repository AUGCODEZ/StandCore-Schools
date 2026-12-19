import { isSupabaseConfigured, supabase } from './supabase';

export type PushPermissionStatus =
  | NotificationPermission
  | 'unsupported';

export interface PushSubscriptionStatus {
  supported: boolean;
  permission: PushPermissionStatus;
  isSubscribed: boolean;
  hasVapidKey: boolean;
  endpoint: string | null;
}

export interface PushActionResult {
  ok: boolean;
  isSubscribed: boolean;
  permission: PushPermissionStatus;
  message: string;
}

const SERVICE_WORKER_PATH = '/sw.js';

export function isWebPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function getConfiguredVapidPublicKey(): string {
  return import.meta.env.VITE_VAPID_PUBLIC_KEY?.trim() ?? '';
}

/**
 * Converts a URL-safe base64 VAPID public key string into a concrete
 * ArrayBuffer-backed Uint8Array accepted by `PushManager.subscribe()`.
 */
export function urlBase64ToUint8Array(
  base64String: string,
): Uint8Array<ArrayBuffer> {
  const clean = base64String.trim();
  const padding = '='.repeat((4 - (clean.length % 4)) % 4);
  const base64 = (clean + padding).replace(/-/g, '+').replace(/_/g, '/');

  const rawData = globalThis.atob(base64);

  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function registerPushServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!isWebPushSupported()) return null;
  const registration = await navigator.serviceWorker.register(SERVICE_WORKER_PATH, {
    scope: '/',
  });
  await navigator.serviceWorker.ready;
  return registration;
}

export async function getPushSubscriptionStatus(): Promise<PushSubscriptionStatus> {
  const hasVapidKey = Boolean(getConfiguredVapidPublicKey());
  if (!isWebPushSupported()) {
    return {
      supported: false,
      permission: 'unsupported',
      isSubscribed: false,
      hasVapidKey,
      endpoint: null,
    };
  }

  const permission = Notification.permission;
  try {
    const existingReg = await navigator.serviceWorker.getRegistration('/');
    if (!existingReg) {
      return {
        supported: true,
        permission,
        isSubscribed: false,
        hasVapidKey,
        endpoint: null,
      };
    }

    const subscription = await existingReg.pushManager.getSubscription();
    return {
      supported: true,
      permission,
      isSubscribed: Boolean(subscription),
      hasVapidKey,
      endpoint: subscription?.endpoint ?? null,
    };
  } catch {
    return {
      supported: true,
      permission,
      isSubscribed: false,
      hasVapidKey,
      endpoint: null,
    };
  }
}

/**
 * Requests notification permission (only inside an explicit user action),
 * registers `/sw.js`, subscribes via PushManager, and upserts the subscription
 * into Supabase `public.push_subscriptions`.
 */
export async function subscribeUserToPush(
  userId: string,
): Promise<PushActionResult> {
  if (!isWebPushSupported()) {
    return {
      ok: false,
      isSubscribed: false,
      permission: 'unsupported',
      message: 'Web Push is not supported in this browser.',
    };
  }

  if (!userId.trim()) {
    return {
      ok: false,
      isSubscribed: false,
      permission: Notification.permission,
      message: 'Sign in with a verified school account to enable push alerts.',
    };
  }

  const vapidPublicKey = getConfiguredVapidPublicKey();
  if (!vapidPublicKey) {
    return {
      ok: false,
      isSubscribed: false,
      permission: Notification.permission,
      message:
        'Push alerts require VITE_VAPID_PUBLIC_KEY to be configured in the environment.',
    };
  }

  if (!isSupabaseConfigured || !supabase) {
    return {
      ok: false,
      isSubscribed: false,
      permission: Notification.permission,
      message: 'Supabase client is not configured.',
    };
  }

  try {
    const permission =
      Notification.permission === 'granted'
        ? 'granted'
        : await Notification.requestPermission();

    if (permission !== 'granted') {
      return {
        ok: false,
        isSubscribed: false,
        permission,
        message:
          permission === 'denied'
            ? 'Notifications are blocked by your browser settings.'
            : 'Notification permission was dismissed.',
      };
    }

    const registration = await registerPushServiceWorker();
    if (!registration) {
      return {
        ok: false,
        isSubscribed: false,
        permission,
        message: 'Unable to register push service worker.',
      };
    }

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      const applicationServerKey = urlBase64ToUint8Array(vapidPublicKey);
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey,
      });
    }

    const json = subscription.toJSON();
    const endpoint = json.endpoint ?? subscription.endpoint;
    const p256dh = json.keys?.p256dh ?? '';
    const auth = json.keys?.auth ?? '';

    if (!endpoint || !p256dh || !auth) {
      return {
        ok: false,
        isSubscribed: false,
        permission,
        message: 'Browser returned an incomplete push subscription key set.',
      };
    }

    const { error } = await supabase.from('push_subscriptions').upsert(
      {
        user_id: userId,
        endpoint,
        p256dh,
        auth,
      },
      { onConflict: 'endpoint' },
    );

    if (error) {
      return {
        ok: false,
        isSubscribed: false,
        permission,
        message: error.message || 'Unable to save push subscription.',
      };
    }

    return {
      ok: true,
      isSubscribed: true,
      permission,
      message: 'Background push alerts enabled for this browser.',
    };
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : 'Unable to enable push notifications.';
    return {
      ok: false,
      isSubscribed: false,
      permission: Notification.permission,
      message,
    };
  }
}

export async function unsubscribeUserFromPush(
  userId: string,
): Promise<PushActionResult> {
  if (!isWebPushSupported()) {
    return {
      ok: false,
      isSubscribed: false,
      permission: 'unsupported',
      message: 'Web Push is not supported in this browser.',
    };
  }

  try {
    const registration = await navigator.serviceWorker.getRegistration('/');
    const subscription = await registration?.pushManager.getSubscription();
    const endpoint = subscription?.endpoint ?? null;

    if (subscription) {
      await subscription.unsubscribe();
    }

    if (endpoint && userId.trim() && isSupabaseConfigured && supabase) {
      await supabase
        .from('push_subscriptions')
        .delete()
        .eq('user_id', userId)
        .eq('endpoint', endpoint);
    }

    return {
      ok: true,
      isSubscribed: false,
      permission: Notification.permission,
      message: 'Background push alerts disabled on this browser.',
    };
  } catch (err) {
    return {
      ok: false,
      isSubscribed: false,
      permission: Notification.permission,
      message:
        err instanceof Error
          ? err.message
          : 'Unable to disable push notifications.',
    };
  }
}
