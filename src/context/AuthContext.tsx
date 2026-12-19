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
import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js';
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

export type AuthStateChangeDecision =
  | 'ignore'
  | 'silent_session_update'
  | 'clear_signed_out'
  | 'load_new_session';

export interface AuthStateChangeEvaluation {
  decision: AuthStateChangeDecision;
  userChanged: boolean;
  tokenChanged: boolean;
  nextUserId: string | null;
}

/**
 * Classifies Supabase `onAuthStateChange` events so background focus recovery
 * (`SIGNED_IN` / `TOKEN_REFRESHED` for the already-loaded user) updates session
 * silently without triggering full-page loading screens or unmounting the router.
 */
export function evaluateAuthStateChange(params: {
  event: AuthChangeEvent;
  prevSession: Session | null;
  nextSession: Session | null;
  loadedUserId: string | null;
  hasLoadedWorkspace: boolean;
  initialBootComplete?: boolean;
}): AuthStateChangeEvaluation {
  const {
    event,
    prevSession,
    nextSession,
    loadedUserId,
    hasLoadedWorkspace,
    initialBootComplete = true,
  } = params;
  const prevUserId = prevSession?.user?.id ?? null;
  const nextUserId = nextSession?.user?.id ?? null;
  const prevAccessToken = prevSession?.access_token ?? null;
  const nextAccessToken = nextSession?.access_token ?? null;

  const userChanged = prevUserId !== nextUserId;
  const tokenChanged = prevAccessToken !== nextAccessToken;

  if (event === 'SIGNED_OUT' || (!nextSession && prevSession !== null)) {
    return {
      decision: 'clear_signed_out',
      userChanged,
      tokenChanged,
      nextUserId: null,
    };
  }

  if (!nextSession) {
    return {
      decision: 'ignore',
      userChanged: false,
      tokenChanged: false,
      nextUserId: null,
    };
  }

  if (event === 'INITIAL_SESSION' && !initialBootComplete) {
    return {
      decision: 'ignore',
      userChanged: false,
      tokenChanged: false,
      nextUserId,
    };
  }

  const isSameLoadedUser =
    hasLoadedWorkspace && loadedUserId !== null && loadedUserId === nextUserId;

  if (
    event === 'TOKEN_REFRESHED' ||
    ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && isSameLoadedUser)
  ) {
    return {
      decision: userChanged || tokenChanged ? 'silent_session_update' : 'ignore',
      userChanged,
      tokenChanged,
      nextUserId,
    };
  }

  if ((event === 'USER_UPDATED' || event === 'PASSWORD_RECOVERY') && isSameLoadedUser) {
    return {
      decision:
        event === 'USER_UPDATED' || userChanged || tokenChanged
          ? 'silent_session_update'
          : 'ignore',
      userChanged: event === 'USER_UPDATED' ? true : userChanged,
      tokenChanged,
      nextUserId,
    };
  }

  return {
    decision: 'load_new_session',
    userChanged,
    tokenChanged,
    nextUserId,
  };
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
  const sessionRef = useRef<Session | null>(null);
  const loadedUserIdRef = useRef<string | null>(null);
  const hasLoadedWorkspaceRef = useRef<boolean>(false);
  const initialBootCompleteRef = useRef<boolean>(false);
  const loadSeqRef = useRef<number>(0);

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
      initialBootCompleteRef.current = true;
      setIsLoading(false);
      return;
    }

    let isMounted = true;
    initialBootCompleteRef.current = false;
    const bootSeq = ++loadSeqRef.current;

    void getCurrentSession().then(async (result) => {
      if (!isMounted || bootSeq !== loadSeqRef.current) return;
      const initialSession = result.error ? null : result.data;
      const initialUserId = initialSession?.user?.id ?? null;
      sessionRef.current = initialSession;
      setSession(initialSession);
      setUser(initialSession?.user ?? null);
      hadActiveSessionRef.current = Boolean(initialSession);
      await loadWorkspaceData(initialSession);
      if (!isMounted || bootSeq !== loadSeqRef.current) return;
      loadedUserIdRef.current = initialUserId;
      hasLoadedWorkspaceRef.current = true;
      initialBootCompleteRef.current = true;
      setIsLoading(false);
    });

    const unsubscribe = listenToAuthChanges((event, nextSession) => {
      if (!isMounted) return;

      const evaluation = evaluateAuthStateChange({
        event,
        prevSession: sessionRef.current,
        nextSession,
        loadedUserId: loadedUserIdRef.current,
        hasLoadedWorkspace: hasLoadedWorkspaceRef.current,
        initialBootComplete: initialBootCompleteRef.current,
      });

      if (event === 'PASSWORD_RECOVERY') {
        setIsRecoveryMode(true);
      }

      if (evaluation.decision === 'ignore') {
        return;
      }

      if (evaluation.decision === 'clear_signed_out') {
        loadSeqRef.current += 1;
        if (hadActiveSessionRef.current && !manualSignOutRef.current) {
          setSessionExpired(true);
        }
        manualSignOutRef.current = false;
        hadActiveSessionRef.current = false;
        sessionRef.current = null;
        loadedUserIdRef.current = null;
        hasLoadedWorkspaceRef.current = false;
        initialBootCompleteRef.current = true;
        setIsRecoveryMode(false);
        setSession(null);
        setUser(null);
        clearWorkspaceState();
        setIsLoading(false);
        return;
      }

      if (nextSession) {
        hadActiveSessionRef.current = true;
        setSessionExpired(false);
      }

      if (evaluation.decision === 'silent_session_update') {
        sessionRef.current = nextSession;
        if (evaluation.userChanged || evaluation.tokenChanged) {
          setSession(nextSession);
        }
        if (evaluation.userChanged) {
          setUser(nextSession?.user ?? null);
        }
        return;
      }

      const seq = ++loadSeqRef.current;
      sessionRef.current = nextSession;
      if (evaluation.userChanged || evaluation.tokenChanged) {
        setSession(nextSession);
      }
      if (evaluation.userChanged) {
        setUser(nextSession?.user ?? null);
      }

      setIsLoading(true);
      void loadWorkspaceData(nextSession).finally(() => {
        if (!isMounted || seq !== loadSeqRef.current) return;
        loadedUserIdRef.current = evaluation.nextUserId;
        hasLoadedWorkspaceRef.current = true;
        initialBootCompleteRef.current = true;
        setIsLoading(false);
      });
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [clearWorkspaceState, loadWorkspaceData]);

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
    hadActiveSessionRef.current = false;
    loadSeqRef.current += 1;
    sessionRef.current = null;
    loadedUserIdRef.current = null;
    hasLoadedWorkspaceRef.current = false;
    await signOutService();
    setSession(null);
    setUser(null);
    setIsRecoveryMode(false);
    setSessionExpired(false);
    clearWorkspaceState();
  }, [clearWorkspaceState]);

  const refreshSession = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    setIsLoading(true);
    const result = await refreshSupabaseSession();
    const nextSession = result.error ? null : result.data;
    if (!nextSession && hadActiveSessionRef.current) {
      setSessionExpired(true);
    }
    sessionRef.current = nextSession;
    setSession(nextSession);
    setUser(nextSession?.user ?? null);
    await loadWorkspaceData(nextSession);
    if (seq === loadSeqRef.current) {
      loadedUserIdRef.current = nextSession?.user?.id ?? null;
      hasLoadedWorkspaceRef.current = Boolean(nextSession);
      setIsLoading(false);
    }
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
