import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { NavRouteId } from '../types/dashboard';
import { useAuth } from './AuthContext';

export interface GuestTourStep {
  id: string;
  targetId: string;
  routeId: NavRouteId;
  routePath: string;
  title: string;
  description: string;
}

export const GUEST_TOUR_STEPS: readonly GuestTourStep[] = [
  {
    id: 'campus-hub',
    targetId: 'tour-dashboard-metrics',
    routeId: 'dashboard',
    routePath: '/dashboard',
    title: 'Multi-Tenant Campus Hub',
    description:
      "Strict school_id isolation keeps every campus's metrics, roles, and records completely separated at the database layer.",
  },
  {
    id: 'school-community',
    targetId: 'nav-community',
    routeId: 'community',
    routePath: '/community',
    title: 'Moderated School Community',
    description:
      'Click School Community or Next Step to explore dynamic channels, slow-mode controls, and structured peer discussions.',
  },
  {
    id: 'relay-ai',
    targetId: 'nav-relay-ai',
    routeId: 'relay-ai',
    routePath: '/relay-ai',
    title: 'Relay AI Campus Assistant',
    description:
      'Click Relay AI or Next Step to inspect role-scoped slash commands, structured drafts, and campus workflow assistance.',
  },
  {
    id: 'zero-trust-privacy',
    targetId: 'nav-grievances',
    routeId: 'grievances',
    routePath: '/grievances',
    title: 'Zero-Trust Privacy & Telemetry',
    description:
      'Confidential reports use SHA-256 reporter hashing while platform insights track strictly non-PII session telemetry.',
  },
];

export function clampGuestTourStep(index: number): number {
  if (!Number.isFinite(index)) return 0;
  return Math.max(0, Math.min(GUEST_TOUR_STEPS.length - 1, Math.trunc(index)));
}

export interface GuestTourState {
  stepIndex: number;
  isDismissed: boolean;
}

export type GuestTourAction =
  | { type: 'next' }
  | { type: 'prev' }
  | { type: 'jump'; index: number }
  | { type: 'dismiss' }
  | { type: 'restart' };

export function reduceGuestTourState(
  state: GuestTourState,
  action: GuestTourAction,
): GuestTourState {
  switch (action.type) {
    case 'next': {
      if (state.stepIndex >= GUEST_TOUR_STEPS.length - 1) {
        return { ...state, isDismissed: true };
      }
      return {
        stepIndex: clampGuestTourStep(state.stepIndex + 1),
        isDismissed: false,
      };
    }
    case 'prev':
      return {
        ...state,
        stepIndex: clampGuestTourStep(state.stepIndex - 1),
      };
    case 'jump':
      return {
        stepIndex: clampGuestTourStep(action.index),
        isDismissed: false,
      };
    case 'dismiss':
      return { ...state, isDismissed: true };
    case 'restart':
      return { stepIndex: 0, isDismissed: false };
    default:
      return state;
  }
}

export interface GuestModeContextValue {
  isGuestMode: boolean;
  tourStepIndex: number;
  isTourDismissed: boolean;
  enterGuestMode: () => void;
  exitGuestMode: () => void;
  setTourStep: (index: number) => void;
  dismissTour: () => void;
  restartTour: () => void;
}

const DEFAULT_GUEST_CONTEXT: GuestModeContextValue = {
  isGuestMode: false,
  tourStepIndex: 0,
  isTourDismissed: false,
  enterGuestMode: () => {},
  exitGuestMode: () => {},
  setTourStep: () => {},
  dismissTour: () => {},
  restartTour: () => {},
};

const GuestModeContext = createContext<GuestModeContextValue | undefined>(
  undefined,
);

/**
 * Explicit read-only Guest Preview state available from the login screen in all environments.
 * Never creates a real Supabase Auth session and clears automatically once authenticated.
 */
export function GuestModeProvider({
  children,
  initialGuestRequested = false,
  initialTourStepIndex = 0,
  initialTourDismissed = false,
}: {
  children: ReactNode;
  initialGuestRequested?: boolean;
  initialTourStepIndex?: number;
  initialTourDismissed?: boolean;
}) {
  const { session } = useAuth();
  const [isGuestRequested, setIsGuestRequested] = useState(initialGuestRequested);
  const [tourState, setTourState] = useState<GuestTourState>({
    stepIndex: clampGuestTourStep(initialTourStepIndex),
    isDismissed: initialTourDismissed,
  });

  useEffect(() => {
    if (session && isGuestRequested) {
      setIsGuestRequested(false);
      setTourState({ stepIndex: 0, isDismissed: false });
    }
  }, [session, isGuestRequested]);

  const isGuestMode = !session && isGuestRequested;

  const enterGuestMode = useCallback(() => {
    if (session) return;
    setIsGuestRequested(true);
    setTourState({ stepIndex: 0, isDismissed: false });
  }, [session]);

  const exitGuestMode = useCallback(() => {
    setIsGuestRequested(false);
    setTourState({ stepIndex: 0, isDismissed: false });
  }, []);

  const setTourStep = useCallback((index: number) => {
    setTourState((prev) => reduceGuestTourState(prev, { type: 'jump', index }));
  }, []);

  const dismissTour = useCallback(() => {
    setTourState((prev) => reduceGuestTourState(prev, { type: 'dismiss' }));
  }, []);

  const restartTour = useCallback(() => {
    setTourState((prev) => reduceGuestTourState(prev, { type: 'restart' }));
  }, []);

  const value = useMemo<GuestModeContextValue>(
    () => ({
      isGuestMode,
      tourStepIndex: tourState.stepIndex,
      isTourDismissed: tourState.isDismissed,
      enterGuestMode,
      exitGuestMode,
      setTourStep,
      dismissTour,
      restartTour,
    }),
    [
      dismissTour,
      enterGuestMode,
      exitGuestMode,
      isGuestMode,
      restartTour,
      setTourStep,
      tourState.isDismissed,
      tourState.stepIndex,
    ],
  );

  return (
    <GuestModeContext.Provider value={value}>
      {children}
    </GuestModeContext.Provider>
  );
}

export function useGuestMode(): GuestModeContextValue {
  const context = useContext(GuestModeContext);
  return context ?? DEFAULT_GUEST_CONTEXT;
}
