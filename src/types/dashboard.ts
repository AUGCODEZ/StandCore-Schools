import type { UserRole } from './database';

export type AuthRoutePath =
  | '/login'
  | '/register'
  | '/forgot-password'
  | '/reset-password';

export type NavRouteId =
  | 'dashboard'
  | 'grievances'
  | 'community'
  | 'announcements'
  | 'polls'
  | 'events'
  | 'academic-years'
  | 'users'
  | 'insights'
  | 'case-management'
  | 'support-sessions'
  | 'schools'
  | 'platform-insights'
  | 'platform-config'
  | 'relay-ai'
  | 'feedback'
  | 'settings';

export type ActiveRole = Exclude<UserRole, 'super_admin'>;

export interface NavItemConfig {
  id: NavRouteId;
  path: string;
  label: string;
  description: string;
  badge?: string;
}

export interface QuickActionConfig {
  id: string;
  label: string;
  description: string;
  targetRoute: NavRouteId;
  accent?: boolean;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  category: 'system' | 'grievance' | 'announcement' | 'event';
}
