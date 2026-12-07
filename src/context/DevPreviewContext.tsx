import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { PermissionContext } from '../config/permissions';
import type { UserRole } from '../types/database';
import { useAuth } from './AuthContext';

export const IS_DEV_PREVIEW_ENABLED = import.meta.env.DEV;

interface DevPreviewContextValue {
  isPreviewEnabled: boolean;
  isPreviewActive: boolean;
  previewRole: UserRole;
  previewGrievancePermission: boolean;
  previewPermissions: PermissionContext | null;
  enterPreview: (role?: UserRole) => void;
  exitPreview: () => void;
  setPreviewRole: (role: UserRole) => void;
  setPreviewGrievancePermission: (allowed: boolean) => void;
}

const DevPreviewContext = createContext<DevPreviewContextValue | undefined>(undefined);

/**
 * Isolated development-only UI preview state.
 * Completely disabled in production builds and never overrides authenticated sessions.
 */
export function DevPreviewProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const [isPreviewRequested, setIsPreviewRequested] = useState(false);
  const [previewRole, setPreviewRoleState] = useState<UserRole>('student');
  const [previewGrievancePermission, setPreviewGrievancePermission] = useState(true);

  // Never allow preview mode while a real Supabase session exists.
  useEffect(() => {
    if (session && isPreviewRequested) {
      setIsPreviewRequested(false);
    }
  }, [session, isPreviewRequested]);

  const isPreviewActive =
    IS_DEV_PREVIEW_ENABLED && !session && isPreviewRequested;

  const enterPreview = useCallback((role?: UserRole) => {
    if (!IS_DEV_PREVIEW_ENABLED) return;
    if (role) {
      setPreviewRoleState(role);
    }
    setIsPreviewRequested(true);
  }, []);

  const exitPreview = useCallback(() => {
    setIsPreviewRequested(false);
  }, []);

  const setPreviewRole = useCallback((role: UserRole) => {
    if (!IS_DEV_PREVIEW_ENABLED) return;
    setPreviewRoleState(role);
  }, []);

  const previewPermissions = useMemo<PermissionContext | null>(() => {
    if (!isPreviewActive) {
      return null;
    }
    return {
      role: previewRole,
      canAccessGrievances:
        previewRole === 'student'
          ? false
          : previewGrievancePermission &&
            (previewRole === 'counsellor' ||
              previewRole === 'administrator' ||
              previewRole === 'principal'),
      isSuperAdmin: previewRole === 'super_admin',
      isActive: true,
    };
  }, [isPreviewActive, previewRole, previewGrievancePermission]);

  const value = useMemo<DevPreviewContextValue>(
    () => ({
      isPreviewEnabled: IS_DEV_PREVIEW_ENABLED,
      isPreviewActive,
      previewRole,
      previewGrievancePermission,
      previewPermissions,
      enterPreview,
      exitPreview,
      setPreviewRole,
      setPreviewGrievancePermission,
    }),
    [
      isPreviewActive,
      previewRole,
      previewGrievancePermission,
      previewPermissions,
      enterPreview,
      exitPreview,
      setPreviewRole,
    ],
  );

  return (
    <DevPreviewContext.Provider value={value}>
      {children}
    </DevPreviewContext.Provider>
  );
}

export function useDevPreview(): DevPreviewContextValue {
  const context = useContext(DevPreviewContext);
  if (!context) {
    throw new Error('useDevPreview must be used within a DevPreviewProvider');
  }
  return context;
}
