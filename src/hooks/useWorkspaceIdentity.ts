import type { PermissionContext } from '../config/permissions';
import { useAuth } from '../context/AuthContext';
import { useDevPreview } from '../context/DevPreviewContext';
import { useGuestMode } from '../context/GuestModeContext';
import type { UserRole } from '../types/database';

export interface WorkspaceIdentity {
  isAuthenticated: boolean;
  isPreviewActive: boolean;
  isGuestMode: boolean;
  activeRole: UserRole;
  permissions: PermissionContext;
  canMutateRealData: boolean;
}

/**
 * Resolves the active workspace identity for UI layout rendering.
 * Real database mutations and privileged actions must check `canMutateRealData`
 * and verified `AuthContext.permissions`, never dev preview or guest state.
 */
export function useWorkspaceIdentity(): WorkspaceIdentity {
  const { authStatus, permissions, profile } = useAuth();
  const { isPreviewActive, previewPermissions, previewRole } = useDevPreview();
  const { isGuestMode, guestPreviewRole } = useGuestMode();

  if (authStatus === 'authenticated' && permissions && profile) {
    return {
      isAuthenticated: true,
      isPreviewActive: false,
      isGuestMode: false,
      activeRole: profile.role,
      permissions,
      canMutateRealData: true,
    };
  }

  if (isGuestMode) {
    return {
      isAuthenticated: false,
      isPreviewActive: false,
      isGuestMode: true,
      activeRole: guestPreviewRole,
      permissions: {
        role: guestPreviewRole,
        canAccessGrievances: false,
        isSuperAdmin: false,
        isActive: true,
        isGuest: true,
      },
      canMutateRealData: false,
    };
  }

  const fallbackPermissions: PermissionContext = previewPermissions ?? {
    role: previewRole,
    canAccessGrievances: false,
    isSuperAdmin: false,
    isActive: false,
  };

  return {
    isAuthenticated: false,
    isPreviewActive,
    isGuestMode: false,
    activeRole: fallbackPermissions.role,
    permissions: fallbackPermissions,
    canMutateRealData: false,
  };
}
