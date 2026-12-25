import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

export type ToastTone = 'success' | 'error' | 'info';

export interface ToastItem {
  id: string;
  tone: ToastTone;
  title: string;
  description?: string;
  durationMs: number;
}

export interface PushToastOptions {
  tone?: ToastTone;
  title: string;
  description?: string;
  durationMs?: number;
}

interface ToastContextValue {
  toasts: readonly ToastItem[];
  pushToast: (options: PushToastOptions) => string;
  dismissToast: (id: string) => void;
  pauseToast: (id: string) => void;
  resumeToast: (id: string) => void;
}

const DEFAULT_DURATION_MS = 3400;
const MAX_VISIBLE_TOASTS = 4;

type ToastListener = (options: PushToastOptions) => void;
const listeners = new Set<ToastListener>();
let fallbackCounter = 0;

function nextToastId(): string {
  fallbackCounter += 1;
  if (
    typeof globalThis !== 'undefined' &&
    globalThis.crypto &&
    typeof globalThis.crypto.randomUUID === 'function'
  ) {
    return globalThis.crypto.randomUUID();
  }
  return `toast-${Date.now()}-${fallbackCounter}`;
}

function emitToast(options: PushToastOptions): void {
  for (const listener of listeners) {
    listener(options);
  }
}

export const toast = {
  success(title: string, description?: string, durationMs?: number): void {
    emitToast({ tone: 'success', title, description, durationMs });
  },
  error(title: string, description?: string, durationMs?: number): void {
    emitToast({ tone: 'error', title, description, durationMs });
  },
  info(title: string, description?: string, durationMs?: number): void {
    emitToast({ tone: 'info', title, description, durationMs });
  },
};

const NOOP_CONTEXT: ToastContextValue = {
  toasts: [],
  pushToast: () => '',
  dismissToast: () => {},
  pauseToast: () => {},
  resumeToast: () => {},
};

const ToastContext = createContext<ToastContextValue>(NOOP_CONTEXT);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const clearTimer = useCallback((id: string) => {
    const existing = timersRef.current.get(id);
    if (existing !== undefined) {
      clearTimeout(existing);
      timersRef.current.delete(id);
    }
  }, []);

  const dismissToast = useCallback(
    (id: string) => {
      clearTimer(id);
      setToasts((prev) => prev.filter((item) => item.id !== id));
    },
    [clearTimer],
  );

  const scheduleTimer = useCallback(
    (id: string, durationMs: number) => {
      clearTimer(id);
      if (durationMs <= 0) return;
      const timer = setTimeout(() => {
        timersRef.current.delete(id);
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, durationMs);
      timersRef.current.set(id, timer);
    },
    [clearTimer],
  );

  const pushToast = useCallback(
    (options: PushToastOptions): string => {
      const id = nextToastId();
      const durationMs = options.durationMs ?? DEFAULT_DURATION_MS;
      const nextItem: ToastItem = {
        id,
        tone: options.tone ?? 'info',
        title: options.title,
        description: options.description,
        durationMs,
      };

      setToasts((prev) => {
        const next = [...prev, nextItem];
        if (next.length <= MAX_VISIBLE_TOASTS) return next;
        const evicted = next.slice(0, next.length - MAX_VISIBLE_TOASTS);
        for (const old of evicted) {
          clearTimer(old.id);
        }
        return next.slice(next.length - MAX_VISIBLE_TOASTS);
      });

      scheduleTimer(id, durationMs);
      return id;
    },
    [clearTimer, scheduleTimer],
  );

  const pauseToast = useCallback(
    (id: string) => {
      clearTimer(id);
    },
    [clearTimer],
  );

  const resumeToast = useCallback(
    (id: string) => {
      setToasts((prev) => {
        const match = prev.find((t) => t.id === id);
        if (match) {
          scheduleTimer(id, Math.min(match.durationMs, 1800));
        }
        return prev;
      });
    },
    [scheduleTimer],
  );

  useEffect(() => {
    const listener: ToastListener = (options) => {
      pushToast(options);
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, [pushToast]);

  useEffect(() => {
    const activeTimers = timersRef.current;
    return () => {
      for (const timer of activeTimers.values()) {
        clearTimeout(timer);
      }
      activeTimers.clear();
    };
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({
      toasts,
      pushToast,
      dismissToast,
      pauseToast,
      resumeToast,
    }),
    [dismissToast, pauseToast, pushToast, resumeToast, toasts],
  );

  return <ToastContext.Provider value={value}>{children}</ToastContext.Provider>;
}

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}
