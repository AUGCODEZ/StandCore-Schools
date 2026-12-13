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
import type { Session, User } from '@supabase/supabase-js';
import { buildPermissionContext, type PermissionContext } from '../config/permissions';
import {
  checkSupabaseConnection,
  isSupabaseConfigured,
  type SupabaseConnectionState,
} from '../lib/supabase';
import {
  getActiveAcademicYear,
  getCurrentSession,
  getCurrentUserProfile,
  getSchoolById,
  listenToAuthChanges,
  listStudentEnrollments,
  refreshSession as refreshSupabaseSession,
  registerSchoolWorkspace as registerSchoolWorkspaceService,
  signIn as signInService,
  signOut as signOutService,
  signUp as signUpService,
  type RegisterSchoolWorkspaceInput,
  type SignInCredentials,
  type SignUpCredentials,
} from '../services';
import type {
  AcademicYear,
  AccountStatus,
  Profile,
  School,
  SchoolInvitePreview,
  StudentEnrollment,
  UserRole,
} from '../types/database';
import type { NotificationItem } from '../types/dashboard';

export type AuthStatus =
  | 'loading'
  | 'unauthenticated'
  | 'password_recovery'
  | 'pending_approval'
  | 'suspended'
  | 'school_suspended'
  | 'inactive'
  | 'authenticated';

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  school: School | null;
  activeAcademicYear: AcademicYear | null;
  enrollments: StudentEnrollment[];
  role: UserRole | null;
  accountStatus: AccountStatus | null;
  authStatus: AuthStatus;
  permissions: PermissionContext | null;
  isLoading: boolean;
  sessionExpired: boolean;
  clearSessionExpired: () => void;
  signIn: (credentials: SignInCredentials) => Promise<{ error: string | null }>;
  signUp: (credentials: SignUpCredentials) => Promise<{
    error: string | null;
    needsEmailConfirmation?: boolean;
    schoolCodeUsed?: string;
    invitePreview?: SchoolInvitePreview | null;
  }>;
  registerSchoolWorkspace: (
    input: RegisterSchoolWorkspaceInput,
  ) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<void>;
  reloadProfile: () => Promise<void>;
  completePasswordRecovery: () => Promise<void>;
  supabaseState: SupabaseConnectionState;
  supabaseDetail: string;
  recheckSupabase: () => Promise<void>;
  notifications: NotificationItem[];
  unreadNotificationCount: number;
  markAllNotificationsRead: () => void;
  markNotificationRead: (id: string) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function isRecoveryUrl(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  const pathname = window.location.pathname.replace(/\/+$/, '');
  const hash = window.location.hash;
  const search = window.location.search;
  return (
    pathname === '/reset-password' ||
    hash.includes('type=recovery') ||
    search.includes('type=recovery')
  );
}

function resolveAuthStatus(
  session: Session | null,
  profile: Profile | null,
  school: School | null,
  isRecoveryMode: boolean,
): AuthStatus {
  if (!session) {
    return 'unauthenticated';
  }
  if (isRecoveryMode) {
    return 'password_recovery';
  }
  if (!profile) {
    return 'pending_approval';
  }
  if (profile.account_status === 'suspended') {
    return 'suspended';
  }
  if (profile.account_status === 'inactive') {
    return 'inactive';
  }
  const isPlatformOperator =
    Boolean(profile.is_super_admin) || profile.role === 'super_admin';
  if (
    profile.account_status === 'pending' ||
    (!isPlatformOperator && !profile.school_id)
  ) {
    return 'pending_approval';
  }
  if (!isPlatformOperator && profile.school_id && school?.status === 'suspended') {
    return 'school_suspended';
  }
  return 'authenticated';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [school, setSchool] = useState<School | null>(null);
  const [activeAcademicYear, setActiveAcademicYear] = useState<AcademicYear | null>(null);
  const [enrollments, setEnrollments] = useState<StudentEnrollment[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(isSupabaseConfigured);
  const [isRecoveryMode, setIsRecoveryMode] = useState<boolean>(isRecoveryUrl);
  const [sessionExpired, setSessionExpired] = useState<boolean>(false);

  const [supabaseState, setSupabaseState] =
    useState<SupabaseConnectionState>('checking');
  const [supabaseDetail, setSupabaseDetail] = useState<string>(
    'Checking Supabase connectivity',
  );
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const manualSignOutRef = useRef<boolean>(false);
  const hadActiveSessionRef = useRef<boolean>(false);

  const recheckSupabase = useCallback(async () => {
    setSupabaseState('checking');
    setSupabaseDetail('Checking Supabase connectivity');
    try {
      const result = await checkSupabaseConnection();
      setSupabaseState(result.state);
      setSupabaseDetail(result.detail);
      setNotifications(
        result.state === 'unreachable'
          ? [
              {
                id: 'supabase-status',
                title: 'Service connectivity issue',
                message: result.detail,
                timestamp: 'Just now',
                read: false,
                category: 'system',
              },
            ]
          : [],
      );
    } catch {
      // Ignore aborted checks.
    }
  }, []);

  const clearWorkspaceState = useCallback(() => {
    setProfile(null);
    setSchool(null);
    setActiveAcademicYear(null);
    setEnrollments([]);
  }, []);

  const loadWorkspaceData = useCallback(
    async (activeSession: Session | null) => {
      if (!activeSession) {
        clearWorkspaceState();
        return;
      }

      const profileResult = await getCurrentUserProfile();
      if (profileResult.error) {
        clearWorkspaceState();
        return;
      }

      const loadedProfile = profileResult.data;
      setProfile(loadedProfile);

      if (loadedProfile.account_status !== 'active' || !loadedProfile.school_id) {
        setSchool(null);
        setActiveAcademicYear(null);
        setEnrollments([]);
        return;
      }

      const [schoolResult, yearResult] = await Promise.all([
        getSchoolById(loadedProfile.school_id),
        getActiveAcademicYear(loadedProfile.school_id),
      ]);

      setSchool(schoolResult.error ? null : schoolResult.data);
      setActiveAcademicYear(yearResult.error ? null : yearResult.data);

      if (loadedProfile.role === 'student') {
        const enrollmentResult = await listStudentEnrollments(
          loadedProfile.id,
          loadedProfile.school_id,
        );
        setEnrollments(enrollmentResult.error ? [] : enrollmentResult.data);
      } else {
        setEnrollments([]);
      }
    },
    [clearWorkspaceState],
  );

  useEffect(() => {
    void recheckSupabase();
  }, [recheckSupabase]);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setIsLoading(false);
      return;
    }

    let isMounted = true;

    void getCurrentSession().then(async (result) => {
      if (!isMounted) return;
      const initialSession = result.error ? null : result.data;
      setSession(initialSession);
      setUser(initialSession?.user ?? null);
      hadActiveSessionRef.current = Boolean(initialSession);
      await loadWorkspaceData(initialSession);
      if (isMounted) {
        setIsLoading(false);
      }
    });

    const unsubscribe = listenToAuthChanges((event, nextSession) => {
      if (!isMounted) return;

      if (event === 'PASSWORD_RECOVERY') {
        setIsRecoveryMode(true);
      }

      if (event === 'SIGNED_OUT') {
        if (hadActiveSessionRef.current && !manualSignOutRef.current) {
          setSessionExpired(true);
        }
        manualSignOutRef.current = false;
        hadActiveSessionRef.current = false;
        setIsRecoveryMode(false);
      } else if (nextSession) {
        hadActiveSessionRef.current = true;
        setSessionExpired(false);
      }

      setSession(nextSession);
      setUser(nextSession?.user ?? null);

      setIsLoading(true);
      void loadWorkspaceData(nextSession).finally(() => {
        if (isMounted) {
          setIsLoading(false);
        }
      });
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [loadWorkspaceData]);

  const signIn = useCallback(
    async (credentials: SignInCredentials): Promise<{ error: string | null }> => {
      setSessionExpired(false);
      const result = await signInService(credentials);
      if (result.error) {
        return { error: result.error.message };
      }
      setIsRecoveryMode(false);
      return { error: null };
    },
    [],
  );

  const signUp = useCallback(
    async (
      credentials: SignUpCredentials,
    ): Promise<{
      error: string | null;
      needsEmailConfirmation?: boolean;
      schoolCodeUsed?: string;
      invitePreview?: SchoolInvitePreview | null;
    }> => {
      setSessionExpired(false);
      const result = await signUpService(credentials);
      if (result.error) {
        return { error: result.error.message };
      }
      setIsRecoveryMode(false);
      return {
        error: null,
        needsEmailConfirmation: result.data.needsEmailConfirmation,
        schoolCodeUsed: result.data.schoolCodeUsed,
        invitePreview: result.data.invitePreview ?? null,
      };
    },
    [],
  );

  const registerSchoolWorkspace = useCallback(
    async (
      input: RegisterSchoolWorkspaceInput,
    ): Promise<{ error: string | null }> => {
      setSessionExpired(false);
      const result = await registerSchoolWorkspaceService(input);
      if (result.error) {
        return { error: result.error.message };
      }
      setIsRecoveryMode(false);
      return { error: null };
    },
    [],
  );

  const signOut = useCallback(async () => {
    manualSignOutRef.current = true;
    await signOutService();
    setSession(null);
    setUser(null);
    setIsRecoveryMode(false);
    setSessionExpired(false);
    clearWorkspaceState();
  }, [clearWorkspaceState]);

  const refreshSession = useCallback(async () => {
    setIsLoading(true);
    const result = await refreshSupabaseSession();
    const nextSession = result.error ? null : result.data;
    if (!nextSession && hadActiveSessionRef.current) {
      setSessionExpired(true);
    }
    setSession(nextSession);
    setUser(nextSession?.user ?? null);
    await loadWorkspaceData(nextSession);
    setIsLoading(false);
  }, [loadWorkspaceData]);

  const reloadProfile = useCallback(async () => {
    if (!session) return;
    setIsLoading(true);
    await loadWorkspaceData(session);
    setIsLoading(false);
  }, [session, loadWorkspaceData]);

  const completePasswordRecovery = useCallback(async () => {
    setIsRecoveryMode(false);
    if (session) {
      await loadWorkspaceData(session);
    }
  }, [session, loadWorkspaceData]);

  const clearSessionExpired = useCallback(() => {
    setSessionExpired(false);
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((item) => ({ ...item, read: true })));
  }, []);

  const markNotificationRead = useCallback((id: string) => {
    setNotifications((prev) =>
      prev.map((item) => (item.id === id ? { ...item, read: true } : item)),
    );
  }, []);

  const authStatus: AuthStatus = useMemo(() => {
    if (isLoading) {
      return 'loading';
    }
    return resolveAuthStatus(session, profile, school, isRecoveryMode);
  }, [isLoading, session, profile, school, isRecoveryMode]);

  const permissions = useMemo(() => {
    if (authStatus !== 'authenticated') {
      return null;
    }
    return buildPermissionContext(profile);
  }, [authStatus, profile]);

  const unreadNotificationCount = useMemo(
    () => notifications.filter((item) => !item.read).length,
    [notifications],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      session,
      profile,
      school,
      activeAcademicYear,
      enrollments,
      role: profile?.role ?? null,
      accountStatus: profile?.account_status ?? null,
      authStatus,
      permissions,
      isLoading,
      sessionExpired,
      clearSessionExpired,
      signIn,
      signUp,
      registerSchoolWorkspace,
      signOut,
      refreshSession,
      reloadProfile,
      completePasswordRecovery,
      supabaseState,
      supabaseDetail,
      recheckSupabase,
      notifications,
      unreadNotificationCount,
      markAllNotificationsRead,
      markNotificationRead,
    }),
    [
      user,
      session,
      profile,
      school,
      activeAcademicYear,
      enrollments,
      authStatus,
      permissions,
      isLoading,
      sessionExpired,
      clearSessionExpired,
      signIn,
      signUp,
      registerSchoolWorkspace,
      signOut,
      refreshSession,
      reloadProfile,
      completePasswordRecovery,
      supabaseState,
      supabaseDetail,
      recheckSupabase,
      notifications,
      unreadNotificationCount,
      markAllNotificationsRead,
      markNotificationRead,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
