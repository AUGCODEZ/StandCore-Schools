import type { PermissionContext } from '../config/permissions';
import { useAuth } from '../context/AuthContext';
import { useDevPreview } from '../context/DevPreviewContext';
import type { UserRole } from '../types/database';

export interface WorkspaceIdentity {
  isAuthenticated: boolean;
  isPreviewActive: boolean;
  activeRole: UserRole;
  permissions: PermissionContext;
  canMutateRealData: boolean;
}

/**
 * Resolves the active workspace identity for UI layout rendering.
 * Real database mutations and privileged actions must check `canMutateRealData`
 * and verified `AuthContext.permissions`, never dev preview state.
 */
export function useWorkspaceIdentity(): WorkspaceIdentity {
  const { authStatus, permissions, profile } = useAuth();
  const { isPreviewActive, previewPermissions, previewRole } = useDevPreview();

  if (authStatus === 'authenticated' && permissions && profile) {
    return {
      isAuthenticated: true,
      isPreviewActive: false,
      activeRole: profile.role,
      permissions,
      canMutateRealData: true,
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
    activeRole: fallbackPermissions.role,
    permissions: fallbackPermissions,
    canMutateRealData: false,
  };
}
