import type { UserRole } from '../types/database';
import type { NavItemConfig, NavRouteId, QuickActionConfig } from '../types/dashboard';
import { canAccessRoute, type PermissionContext } from './permissions';

export interface RoleProfileMeta {
  role: UserRole;
  label: string;
  shortLabel: string;
  workspaceTitle: string;
  welcomeSubtitle: string;
  permissionSummary: string;
}

export const ROLE_META: Record<UserRole, RoleProfileMeta> = {
  student: {
    role: 'student',
    label: 'Student',
    shortLabel: 'Student',
    workspaceTitle: 'Student Portal',
    welcomeSubtitle:
      'Class notices, private grievances, campus polls, and school calendar.',
    permissionSummary:
      'Access to personal enrollment, private grievance submissions, school notices, community, polls, events, and Relay AI.',
  },
  teacher: {
    role: 'teacher',
    label: 'Teacher',
    shortLabel: 'Teacher',
    workspaceTitle: 'Faculty Portal',
    welcomeSubtitle:
      'Class notices, student polls, school discussions, and academic calendar.',
    permissionSummary:
      'Access to notices, school community, polls, events, and Relay AI. Confidential student grievance queues are restricted.',
  },
  administrator: {
    role: 'administrator',
    label: 'Administrator',
    shortLabel: 'Admin',
    workspaceTitle: 'School Administration',
    welcomeSubtitle:
      'Academic years, staff & student accounts, school notices, and operations.',
    permissionSummary:
      'School-scoped access to academic years, user accounts, notices, polls, and events. Grievance queue requires explicit permission.',
  },
  principal: {
    role: 'principal',
    label: 'Principal',
    shortLabel: 'Principal',
    workspaceTitle: 'Principal Office',
    welcomeSubtitle:
      'School overview, campus notices, calendar, and grievance oversight.',
    permissionSummary:
      'School-scoped oversight across campus metrics, notices, polls, events, and settings. Grievance oversight requires explicit permission.',
  },
  counsellor: {
    role: 'counsellor',
    label: 'Counsellor',
    shortLabel: 'Counsellor',
    workspaceTitle: 'Student Support',
    welcomeSubtitle:
      'Assigned student cases, counselling sessions, and confidential notes.',
    permissionSummary:
      'Access to support sessions, Relay AI, and confidential assigned cases when explicitly authorized.',
  },
  super_admin: {
    role: 'super_admin',
    label: 'Super Admin',
    shortLabel: 'Super Admin',
    workspaceTitle: 'Platform Admin',
    welcomeSubtitle:
      'School tenants, administrator accounts, and platform configuration.',
    permissionSummary:
      'Platform-level access across registered schools, user accounts, and security configuration.',
  },
};

export const PREVIEWABLE_ROLES: ReadonlyArray<UserRole> = [
  'student',
  'teacher',
  'administrator',
  'principal',
  'counsellor',
  'super_admin',
];

export const ROUTE_PATHS: Record<NavRouteId, string> = {
  dashboard: '/dashboard',
  grievances: '/grievances',
  community: '/community',
  announcements: '/announcements',
  polls: '/polls',
  events: '/events',
  'academic-years': '/academic-years',
  users: '/users',
  insights: '/insights',
  'case-management': '/case-management',
  'support-sessions': '/support-sessions',
  schools: '/schools',
  'platform-insights': '/super-admin/insights',
  'platform-config': '/security-architecture',
  'relay-ai': '/relay-ai',
  feedback: '/feedback',
  settings: '/settings',
};

export function getRouteIdFromPath(pathname: string): NavRouteId | null {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  if (normalized === '/') return 'dashboard';
  const entry = (Object.entries(ROUTE_PATHS) as Array<[NavRouteId, string]>).find(
    ([, path]) => path === normalized,
  );
  return entry ? entry[0] : null;
}

const ROLE_ROUTE_CATALOG: Record<UserRole, NavItemConfig[]> = {
  student: [
    {
      id: 'dashboard',
      path: ROUTE_PATHS.dashboard,
      label: 'Dashboard',
      description: 'Enrollment summary, notices, and school schedule.',
    },
    {
      id: 'grievances',
      path: ROUTE_PATHS.grievances,
      label: 'My Grievances',
      description: 'Submit and track private student grievances.',
    },
    {
      id: 'community',
      path: ROUTE_PATHS.community,
      label: 'School Community',
      description: 'Academic and club discussion channels.',
    },
    {
      id: 'announcements',
      path: ROUTE_PATHS.announcements,
      label: 'Announcements',
      description: 'Official school notices and bulletins.',
    },
    {
      id: 'polls',
      path: ROUTE_PATHS.polls,
      label: 'Polls & Surveys',
      description: 'Active school polls and surveys.',
    },
    {
      id: 'events',
      path: ROUTE_PATHS.events,
      label: 'Events',
      description: 'School calendar and upcoming dates.',
    },
    {
      id: 'relay-ai',
      path: ROUTE_PATHS['relay-ai'],
      label: 'Relay AI',
      description: 'School assistant for notices and policies.',
      badge: 'AI',
    },
    {
      id: 'feedback',
      path: ROUTE_PATHS.feedback,
      label: 'App Feedback',
      description: 'Report bugs, rate experience, and vote on features.',
    },
    {
      id: 'settings',
      path: ROUTE_PATHS.settings,
      label: 'Settings',
      description: 'Display theme, account details, and role permissions.',
    },
  ],
  teacher: [
    {
      id: 'dashboard',
      path: ROUTE_PATHS.dashboard,
      label: 'Dashboard',
      description: 'Class notices, community, and school calendar.',
    },
    {
      id: 'community',
      path: ROUTE_PATHS.community,
      label: 'School Community',
      description: 'Faculty and student channels.',
    },
    {
      id: 'announcements',
      path: ROUTE_PATHS.announcements,
      label: 'Announcements',
      description: 'Class and campus notices.',
    },
    {
      id: 'polls',
      path: ROUTE_PATHS.polls,
      label: 'Polls & Surveys',
      description: 'Student feedback polls.',
    },
    {
      id: 'events',
      path: ROUTE_PATHS.events,
      label: 'Events',
      description: 'Academic and faculty calendar.',
    },
    {
      id: 'relay-ai',
      path: ROUTE_PATHS['relay-ai'],
      label: 'Relay AI',
      description: 'Draft notices and lesson communications.',
      badge: 'AI',
    },
    {
      id: 'feedback',
      path: ROUTE_PATHS.feedback,
      label: 'App Feedback',
      description: 'Report bugs, rate experience, and vote on features.',
    },
    {
      id: 'settings',
      path: ROUTE_PATHS.settings,
      label: 'Settings',
      description: 'Display theme and account settings.',
    },
  ],
  administrator: [
    {
      id: 'dashboard',
      path: ROUTE_PATHS.dashboard,
      label: 'Dashboard',
      description: 'School operations, academic calendar, and user status.',
    },
    {
      id: 'grievances',
      path: ROUTE_PATHS.grievances,
      label: 'Grievance Queue',
      description: 'School grievance triage (requires permission).',
    },
    {
      id: 'community',
      path: ROUTE_PATHS.community,
      label: 'Community Moderation',
      description: 'Moderate school channels.',
    },
    {
      id: 'announcements',
      path: ROUTE_PATHS.announcements,
      label: 'Announcements',
      description: 'Publish and manage school notices.',
    },
    {
      id: 'polls',
      path: ROUTE_PATHS.polls,
      label: 'Polls & Surveys',
      description: 'Manage school surveys.',
    },
    {
      id: 'events',
      path: ROUTE_PATHS.events,
      label: 'Events',
      description: 'Manage school calendar.',
    },
    {
      id: 'academic-years',
      path: ROUTE_PATHS['academic-years'],
      label: 'Academic Years',
      description: 'Configure active school year and term dates.',
    },
    {
      id: 'users',
      path: ROUTE_PATHS.users,
      label: 'School Users',
      description: 'Provision accounts and manage roles.',
    },
    {
      id: 'relay-ai',
      path: ROUTE_PATHS['relay-ai'],
      label: 'Relay AI',
      description: 'Draft notices and operational checklists.',
      badge: 'AI',
    },
    {
      id: 'feedback',
      path: ROUTE_PATHS.feedback,
      label: 'App Feedback',
      description: 'Report bugs, rate experience, and vote on features.',
    },
    {
      id: 'settings',
      path: ROUTE_PATHS.settings,
      label: 'Settings',
      description: 'School profile, theme, and role permissions.',
    },
  ],
  principal: [
    {
      id: 'dashboard',
      path: ROUTE_PATHS.dashboard,
      label: 'Dashboard',
      description: 'School status, academic cycle, and oversight.',
    },
    {
      id: 'grievances',
      path: ROUTE_PATHS.grievances,
      label: 'Grievance Oversight',
      description: 'Escalated cases (requires permission).',
    },
    {
      id: 'community',
      path: ROUTE_PATHS.community,
      label: 'Community Moderation',
      description: 'Moderate campus discussion channels.',
    },
    {
      id: 'insights',
      path: ROUTE_PATHS.insights,
      label: 'Campus Insights',
      description: 'School-wide attendance and engagement metrics.',
    },
    {
      id: 'users',
      path: ROUTE_PATHS.users,
      label: 'School Directory',
      description: 'School directory, account provisioning, and class join QR passes.',
    },
    {
      id: 'announcements',
      path: ROUTE_PATHS.announcements,
      label: 'Announcements',
      description: 'School-wide notices and bulletins.',
    },
    {
      id: 'polls',
      path: ROUTE_PATHS.polls,
      label: 'Polls & Surveys',
      description: 'School survey results.',
    },
    {
      id: 'events',
      path: ROUTE_PATHS.events,
      label: 'Events',
      description: 'School calendar and key dates.',
    },
    {
      id: 'relay-ai',
      path: ROUTE_PATHS['relay-ai'],
      label: 'Relay AI',
      description: 'School communications assistant.',
      badge: 'AI',
    },
    {
      id: 'feedback',
      path: ROUTE_PATHS.feedback,
      label: 'App Feedback',
      description: 'Report bugs, rate experience, and vote on features.',
    },
    {
      id: 'settings',
      path: ROUTE_PATHS.settings,
      label: 'School Settings',
      description: 'School configuration and permissions.',
    },
  ],
  counsellor: [
    {
      id: 'dashboard',
      path: ROUTE_PATHS.dashboard,
      label: 'Dashboard',
      description: 'Assigned cases and support schedule.',
    },
    {
      id: 'grievances',
      path: ROUTE_PATHS.grievances,
      label: 'Case Queue',
      description: 'Assigned student grievance cases.',
    },
    {
      id: 'case-management',
      path: ROUTE_PATHS['case-management'],
      label: 'Case Notes',
      description: 'Confidential case records and follow-ups.',
    },
    {
      id: 'support-sessions',
      path: ROUTE_PATHS['support-sessions'],
      label: 'Support Sessions',
      description: 'Student counselling schedule.',
    },
    {
      id: 'relay-ai',
      path: ROUTE_PATHS['relay-ai'],
      label: 'Relay AI',
      description: 'Draft support check-in guides.',
      badge: 'AI',
    },
    {
      id: 'feedback',
      path: ROUTE_PATHS.feedback,
      label: 'App Feedback',
      description: 'Report bugs, rate experience, and vote on features.',
    },
    {
      id: 'settings',
      path: ROUTE_PATHS.settings,
      label: 'Settings',
      description: 'Account details and display theme.',
    },
  ],
  super_admin: [
    {
      id: 'dashboard',
      path: ROUTE_PATHS.dashboard,
      label: 'Dashboard',
      description: 'Platform tenants and security posture.',
    },
    {
      id: 'schools',
      path: ROUTE_PATHS.schools,
      label: 'Schools',
      description: 'Register and manage school tenants.',
    },
    {
      id: 'platform-insights',
      path: ROUTE_PATHS['platform-insights'],
      label: 'Platform Insights',
      description: 'Privacy-safe visitor sessions, school activity, and traffic metrics.',
    },
    {
      id: 'users',
      path: ROUTE_PATHS.users,
      label: 'Tenant Accounts',
      description: 'Manage school administrator accounts.',
    },
    {
      id: 'platform-config',
      path: ROUTE_PATHS['platform-config'],
      label: 'Security Architecture',
      description: 'Temporary overview of auth, QR onboarding, and RLS safeguards.',
      badge: 'TEMP',
    },
    {
      id: 'feedback',
      path: ROUTE_PATHS.feedback,
      label: 'Feedback Centre',
      description: 'Triage product feedback, status, and official replies.',
    },
    {
      id: 'settings',
      path: ROUTE_PATHS.settings,
      label: 'Settings',
      description: 'Account, theme, and diagnostics.',
    },
  ],
};

const GUEST_PREVIEW_EXTRA_ITEMS: Readonly<
  Partial<Record<NavRouteId, NavItemConfig>>
> = {
  'case-management': {
    id: 'case-management',
    path: ROUTE_PATHS['case-management'],
    label: 'Case Notes',
    description: 'Read-only preview of student case notes.',
  },
  'support-sessions': {
    id: 'support-sessions',
    path: ROUTE_PATHS['support-sessions'],
    label: 'Support Sessions',
    description: 'Read-only preview of student counselling sessions.',
  },
  users: {
    id: 'users',
    path: ROUTE_PATHS.users,
    label: 'School Directory',
    description: 'Read-only preview of school staff and student directory.',
  },
};

function appendMissingNavItem(
  catalog: NavItemConfig[],
  item: NavItemConfig | undefined,
): void {
  if (!item || catalog.some((existing) => existing.id === item.id)) return;
  const feedbackIndex = catalog.findIndex((existing) => existing.id === 'feedback');
  const insertAt = feedbackIndex >= 0 ? feedbackIndex : catalog.length;
  catalog.splice(insertAt, 0, item);
}

export function getNavigationForPermissions(
  permissions: PermissionContext,
): NavItemConfig[] {
  const catalog = [...(ROLE_ROUTE_CATALOG[permissions.role] ?? [])];

  if (permissions.isGuest === true) {
    if (permissions.role === 'teacher' || permissions.role === 'principal') {
      appendMissingNavItem(catalog, GUEST_PREVIEW_EXTRA_ITEMS['case-management']);
      appendMissingNavItem(catalog, GUEST_PREVIEW_EXTRA_ITEMS['support-sessions']);
    }
    if (permissions.role === 'principal') {
      appendMissingNavItem(catalog, GUEST_PREVIEW_EXTRA_ITEMS.users);
    }
    return catalog.filter((item) => canAccessRoute(item.id, permissions));
  }

  if (
    permissions.isSuperAdmin &&
    !catalog.some((item) => item.id === 'schools')
  ) {
    catalog.splice(1, 0, {
      id: 'schools',
      path: ROUTE_PATHS.schools,
      label: 'Schools',
      description: 'Register, monitor telemetry, and manage school tenants.',
    });
  }
  if (
    permissions.isSuperAdmin &&
    !catalog.some((item) => item.id === 'platform-insights')
  ) {
    const schoolsIndex = catalog.findIndex((item) => item.id === 'schools');
    const insertIndex = schoolsIndex >= 0 ? schoolsIndex + 1 : 1;
    catalog.splice(insertIndex, 0, {
      id: 'platform-insights',
      path: ROUTE_PATHS['platform-insights'],
      label: 'Platform Insights',
      description: 'Privacy-safe visitor sessions, school activity, and traffic metrics.',
    });
  }
  return catalog.filter((item) => canAccessRoute(item.id, permissions));
}

export function getQuickActionsForRole(
  role: UserRole,
  canAccessGrievances: boolean,
): QuickActionConfig[] {
  switch (role) {
    case 'student':
      return [
        {
          id: 'submit-grievance',
          label: 'New Grievance',
          description: 'Submit a private report',
          targetRoute: 'grievances',
          accent: true,
        },
        {
          id: 'ask-relay',
          label: 'Relay AI',
          description: 'Ask about school policies',
          targetRoute: 'relay-ai',
        },
        {
          id: 'view-polls',
          label: 'Polls & Surveys',
          description: 'Answer open polls',
          targetRoute: 'polls',
        },
        {
          id: 'browse-events',
          label: 'School Calendar',
          description: 'Upcoming school dates',
          targetRoute: 'events',
        },
      ];
    case 'teacher':
      return [
        {
          id: 'post-announcement',
          label: 'Post Notice',
          description: 'Send a class bulletin',
          targetRoute: 'announcements',
          accent: true,
        },
        {
          id: 'create-poll',
          label: 'Create Poll',
          description: 'Collect class feedback',
          targetRoute: 'polls',
        },
        {
          id: 'community-hub',
          label: 'Community',
          description: 'Open discussion channels',
          targetRoute: 'community',
        },
        {
          id: 'ask-relay',
          label: 'Relay AI',
          description: 'Draft notices quickly',
          targetRoute: 'relay-ai',
        },
      ];
    case 'counsellor':
      return [
        ...(canAccessGrievances
          ? [
              {
                id: 'open-cases',
                label: 'Case Queue',
                description: 'Review assigned cases',
                targetRoute: 'grievances' as NavRouteId,
                accent: true,
              },
            ]
          : []),
        {
          id: 'support-sessions',
          label: 'Support Sessions',
          description: 'Counselling schedule',
          targetRoute: 'support-sessions',
          accent: !canAccessGrievances,
        },
        {
          id: 'relay-triage',
          label: 'Relay AI',
          description: 'Check-in templates',
          targetRoute: 'relay-ai',
        },
        {
          id: 'account-settings',
          label: 'Settings',
          description: 'Account & permissions',
          targetRoute: 'settings',
        },
      ];
    case 'principal':
      return [
        ...(canAccessGrievances
          ? [
              {
                id: 'grievance-oversight',
                label: 'Grievance Oversight',
                description: 'Review escalations',
                targetRoute: 'grievances' as NavRouteId,
                accent: true,
              },
            ]
          : []),
        {
          id: 'campus-insights',
          label: 'Campus Insights',
          description: 'School activity metrics',
          targetRoute: 'insights',
          accent: !canAccessGrievances,
        },
        {
          id: 'campus-broadcast',
          label: 'Announcements',
          description: 'Issue school notice',
          targetRoute: 'announcements',
        },
        {
          id: 'school-settings',
          label: 'School Settings',
          description: 'Profile & calendar',
          targetRoute: 'settings',
        },
      ];
    case 'super_admin':
      return [
        {
          id: 'manage-schools',
          label: 'Schools',
          description: 'Register school tenants',
          targetRoute: 'schools',
          accent: true,
        },
        {
          id: 'manage-tenants',
          label: 'Tenant Accounts',
          description: 'Admin role assignments',
          targetRoute: 'users',
        },
        {
          id: 'platform-config',
          label: 'Security Architecture',
          description: 'Auth, QR invites, and RLS safeguards',
          targetRoute: 'platform-config',
        },
        {
          id: 'settings',
          label: 'Settings',
          description: 'Account & display',
          targetRoute: 'settings',
        },
      ];
    case 'administrator':
    default:
      return [
        {
          id: 'school-users',
          label: 'School Users',
          description: 'Provision & manage accounts',
          targetRoute: 'users',
          accent: true,
        },
        {
          id: 'academic-years',
          label: 'Academic Years',
          description: 'Set active school year',
          targetRoute: 'academic-years',
        },
        ...(canAccessGrievances
          ? [
              {
                id: 'triage-grievances',
                label: 'Grievance Queue',
                description: 'Route & assign cases',
                targetRoute: 'grievances' as NavRouteId,
              },
            ]
          : []),
        {
          id: 'publish-notice',
          label: 'Announcements',
          description: 'Manage school notices',
          targetRoute: 'announcements',
        },
      ];
  }
}
