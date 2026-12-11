import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from './AuthContext';

export interface GuestModeContextValue {
  isGuestMode: boolean;
  enterGuestMode: () => void;
  exitGuestMode: () => void;
}

const DEFAULT_GUEST_CONTEXT: GuestModeContextValue = {
  isGuestMode: false,
  enterGuestMode: () => {},
  exitGuestMode: () => {},
};

const GuestModeContext = createContext<GuestModeContextValue | undefined>(
  undefined,
);

/**
 * Explicit read-only Guest Preview state available from the login screen in all environments.
 * Never creates a real Supabase Auth session and clears automatically once authenticated.
 */
export function GuestModeProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const [isGuestRequested, setIsGuestRequested] = useState(false);

  useEffect(() => {
    if (session && isGuestRequested) {
      setIsGuestRequested(false);
    }
  }, [session, isGuestRequested]);

  const isGuestMode = !session && isGuestRequested;

  const enterGuestMode = useCallback(() => {
    if (session) return;
    setIsGuestRequested(true);
  }, [session]);

  const exitGuestMode = useCallback(() => {
    setIsGuestRequested(false);
  }, []);

  const value = useMemo<GuestModeContextValue>(
    () => ({
      isGuestMode,
      enterGuestMode,
      exitGuestMode,
    }),
    [enterGuestMode, exitGuestMode, isGuestMode],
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
