import type { Profile, UserRole } from '../types/database';
import type { NavRouteId } from '../types/dashboard';

export interface PermissionContext {
  role: UserRole;
  canAccessGrievances: boolean;
  isSuperAdmin: boolean;
  isActive: boolean;
  isGuest?: boolean;
}

/**
 * Derives effective permission context strictly from a verified database profile.
 * Never trusts client-supplied role overrides or local storage for real access.
 */
export function buildPermissionContext(profile: Profile | null): PermissionContext | null {
  if (!profile || profile.account_status !== 'active') {
    return null;
  }

  return {
    role: profile.role,
    canAccessGrievances: Boolean(profile.can_access_grievances),
    isSuperAdmin: Boolean(profile.is_super_admin),
    isActive: true,
  };
}

/**
 * Explicit route authorization matrix.
 * Administrative roles do NOT automatically receive grievance queue access unless
 * `canAccessGrievances` is explicitly enabled on their verified profile.
 */
export function canAccessRoute(
  route: NavRouteId,
  permissions: PermissionContext,
): boolean {
  if (!permissions.isActive) {
    return false;
  }

  // Strict Guest Mode isolation: allow only safe read-only preview routes,
  // blocking all admin, staff moderation, counsellor, and super-admin routes.
  if (permissions.isGuest === true) {
    switch (route) {
      case 'dashboard':
      case 'community':
      case 'announcements':
      case 'polls':
      case 'events':
      case 'relay-ai':
      case 'grievances':
      case 'feedback':
      case 'settings':
        return true;
      case 'case-management':
      case 'support-sessions':
      case 'academic-years':
      case 'users':
      case 'insights':
      case 'schools':
      case 'platform-insights':
      case 'platform-config':
      default:
        return false;
    }
  }

  const { role, canAccessGrievances, isSuperAdmin } = permissions;

  switch (route) {
    case 'dashboard':
    case 'feedback':
    case 'settings':
      return true;

    case 'grievances':
      if (role === 'student') return true;
      if (role === 'counsellor' || role === 'administrator' || role === 'principal') {
        return canAccessGrievances;
      }
      return false;

    case 'case-management':
      return role === 'counsellor' && canAccessGrievances;

    case 'support-sessions':
      return role === 'counsellor';

    case 'community':
      return (
        role === 'student' ||
        role === 'teacher' ||
        role === 'administrator' ||
        role === 'principal'
      );

    case 'announcements':
    case 'polls':
    case 'events':
      return (
        role === 'student' ||
        role === 'teacher' ||
        role === 'administrator' ||
        role === 'principal'
      );

    case 'academic-years':
      return role === 'administrator';

    case 'users':
      return role === 'administrator' || role === 'super_admin' || isSuperAdmin;

    case 'insights':
      return role === 'principal';

    case 'schools':
    case 'platform-insights':
      return isSuperAdmin === true;

    case 'platform-config':
      return isSuperAdmin === true || role === 'super_admin';

    case 'relay-ai':
      return role !== 'super_admin';

    default:
      return false;
  }
}
