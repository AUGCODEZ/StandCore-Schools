import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { DashboardShell } from './components/layout/DashboardShell';
import { getRouteIdFromPath, ROUTE_PATHS } from './config/navigation';
import { canAccessRoute } from './config/permissions';
import { AuthProvider, useAuth } from './context/AuthContext';
import {
  DevPreviewProvider,
  IS_DEV_PREVIEW_ENABLED,
  useDevPreview,
} from './context/DevPreviewContext';
import { GuestModeProvider } from './context/GuestModeContext';
import { ThemeProvider } from './context/ThemeContext';
import { useWorkspaceIdentity } from './hooks/useWorkspaceIdentity';
import { trackAnalyticsEvent } from './lib/analyticsTracker';
import { pageTransitionVariants } from './lib/motion';
import { AcademicYearsPage } from './pages/AcademicYearsPage';
import { AnnouncementsPage } from './pages/AnnouncementsPage';
import { AccountStatusGatePage } from './pages/auth/AccountStatusGatePage';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage';
import { SessionLoadingScreen } from './pages/auth/SessionLoadingScreen';
import { SignInPage } from './pages/auth/SignInPage';
import { CaseManagementPage } from './pages/CaseManagementPage';
import { CommunityPage } from './pages/CommunityPage';
import { DashboardPage } from './pages/DashboardPage';
import { EventsPage } from './pages/EventsPage';
import { FeedbackPage } from './pages/FeedbackPage';
import { GrievancesPage } from './pages/GrievancesPage';
import { InsightsPage } from './pages/InsightsPage';
import { PlatformConfigPage } from './pages/PlatformConfigPage';
import { PlatformInsightsPage } from './pages/PlatformInsightsPage';
import { PollsPage } from './pages/PollsPage';
import { RelayAiPage } from './pages/RelayAiPage';
import { SchoolsManagementPage } from './pages/SchoolsManagementPage';
import { SettingsPage } from './pages/SettingsPage';
import { SupportSessionsPage } from './pages/SupportSessionsPage';
import { UsersManagementPage } from './pages/UsersManagementPage';
import type { AuthRoutePath, NavRouteId } from './types/dashboard';

function getInitialAuthRoute(): AuthRoutePath {
  if (typeof window === 'undefined') {
    return '/login';
  }
  const path = window.location.pathname.replace(/\/+$/, '');
  if (path === '/forgot-password') return '/forgot-password';
  if (path === '/reset-password' || window.location.hash.includes('type=recovery')) {
    return '/reset-password';
  }
  if (path === '/register' || new URLSearchParams(window.location.search).has('invite')) {
    return '/register';
  }
  return '/login';
}

function getInitialDashboardRoute(): NavRouteId {
  if (typeof window === 'undefined') {
    return 'dashboard';
  }
  return getRouteIdFromPath(window.location.pathname) ?? 'dashboard';
}

function syncBrowserPath(targetPath: string): void {
  if (typeof window === 'undefined') return;
  const current = window.location.pathname.replace(/\/+$/, '') || '/';
  if (current !== targetPath) {
    window.history.pushState({}, '', targetPath);
  }
}

function ApplicationRouter() {
  const { authStatus, profile } = useAuth();
  const { isPreviewActive } = useDevPreview();
  const { permissions, isAuthenticated, isGuestMode } = useWorkspaceIdentity();

  const [authRoute, setAuthRoute] = useState<AuthRoutePath>(getInitialAuthRoute);
  const [activeRoute, setActiveRoute] = useState<NavRouteId>(getInitialDashboardRoute);

  const navigateAuth = useCallback((path: AuthRoutePath) => {
    setAuthRoute(path);
    syncBrowserPath(path);
  }, []);

  const navigateWorkspace = useCallback(
    (route: NavRouteId) => {
      const target = canAccessRoute(route, permissions) ? route : 'dashboard';
      setActiveRoute(target);
      syncBrowserPath(ROUTE_PATHS[target]);
    },
    [permissions],
  );

  // Listen to browser Back / Forward navigation.
  useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname.replace(/\/+$/, '');
      if (
        path === '/forgot-password' ||
        path === '/reset-password' ||
        path === '/login' ||
        path === '/register'
      ) {
        setAuthRoute(path);
        return;
      }
      const matched = getRouteIdFromPath(path);
      if (matched) {
        setActiveRoute(matched);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Enforce protected route access whenever permissions or route change.
  useEffect(() => {
    if (
      authStatus === 'authenticated' ||
      isGuestMode ||
      (IS_DEV_PREVIEW_ENABLED && isPreviewActive)
    ) {
      if (!canAccessRoute(activeRoute, permissions)) {
        setActiveRoute('dashboard');
        syncBrowserPath(ROUTE_PATHS.dashboard);
      }
    }
  }, [activeRoute, authStatus, isGuestMode, isPreviewActive, permissions]);

  // Move URL cleanly to /dashboard when entering Guest Mode or authenticating from /login or /register pages.
  useEffect(() => {
    if ((!isGuestMode && !isAuthenticated) || typeof window === 'undefined') return;
    const current = window.location.pathname.replace(/\/+$/, '') || '/';
    if (
      current === '/login' ||
      current === '/register' ||
      current === '/forgot-password' ||
      current === '/reset-password' ||
      current === '/'
    ) {
      const targetRoute = canAccessRoute(activeRoute, permissions) ? activeRoute : 'dashboard';
      setActiveRoute(targetRoute);
      syncBrowserPath(ROUTE_PATHS[targetRoute]);
    }
  }, [activeRoute, isAuthenticated, isGuestMode, permissions]);

  const canRenderWorkspaceNow =
    isAuthenticated || isGuestMode || (IS_DEV_PREVIEW_ENABLED && isPreviewActive);

  const resolvedEffectiveRoute: NavRouteId = canAccessRoute(activeRoute, permissions)
    ? activeRoute
    : 'dashboard';

  const trackedRoutePath =
    authStatus === 'loading'
      ? null
      : canRenderWorkspaceNow
        ? ROUTE_PATHS[resolvedEffectiveRoute]
        : authRoute;

  const isExcludedSuperAdmin = Boolean(
    permissions.isSuperAdmin || profile?.is_super_admin,
  );

  // Non-blocking route page_view analytics tracking (excludes Super Admins).
  useEffect(() => {
    if (!trackedRoutePath) return;
    if (
      authStatus === 'pending_approval' ||
      authStatus === 'suspended' ||
      authStatus === 'school_suspended' ||
      authStatus === 'inactive' ||
      authStatus === 'password_recovery'
    ) {
      return;
    }

    void trackAnalyticsEvent({
      eventType: 'page_view',
      routePath: trackedRoutePath,
      isSuperAdmin: isExcludedSuperAdmin,
    });
  }, [authStatus, isExcludedSuperAdmin, trackedRoutePath]);

  // 1. Loading state: never flash protected workspace UI while session is verifying.
  if (authStatus === 'loading') {
    return <SessionLoadingScreen />;
  }

  // 2. Password recovery session state.
  if (authStatus === 'password_recovery') {
    return (
      <ResetPasswordPage
        onBackToSignIn={() => navigateAuth('/login')}
        onRequestNewLink={() => navigateAuth('/forgot-password')}
      />
    );
  }

  // 3. Non-active authenticated account or suspended school states.
  if (
    authStatus === 'pending_approval' ||
    authStatus === 'suspended' ||
    authStatus === 'school_suspended' ||
    authStatus === 'inactive'
  ) {
    return <AccountStatusGatePage status={authStatus} />;
  }

  // 4. Unauthenticated state (unless in read-only Guest Mode or development-only preview mode).
  const canRenderWorkspace =
    isAuthenticated || isGuestMode || (IS_DEV_PREVIEW_ENABLED && isPreviewActive);

  if (!canRenderWorkspace) {
    if (authRoute === '/forgot-password') {
      return <ForgotPasswordPage onBackToSignIn={() => navigateAuth('/login')} />;
    }
    if (authRoute === '/reset-password') {
      return (
        <ResetPasswordPage
          onBackToSignIn={() => navigateAuth('/login')}
          onRequestNewLink={() => navigateAuth('/forgot-password')}
        />
      );
    }
    if (authRoute === '/register') {
      return (
        <SignInPage
          initialMode="signup"
          onNavigateForgotPassword={() => navigateAuth('/forgot-password')}
        />
      );
    }
    return (
      <SignInPage
        onNavigateForgotPassword={() => navigateAuth('/forgot-password')}
      />
    );
  }

  const effectiveRoute: NavRouteId = canAccessRoute(activeRoute, permissions)
    ? activeRoute
    : 'dashboard';

  const renderPage = () => {
    switch (effectiveRoute) {
      case 'grievances':
        return <GrievancesPage />;
      case 'community':
        return <CommunityPage />;
      case 'announcements':
        return <AnnouncementsPage />;
      case 'polls':
        return <PollsPage />;
      case 'events':
        return <EventsPage />;
      case 'academic-years':
        return <AcademicYearsPage />;
      case 'users':
        return <UsersManagementPage />;
      case 'insights':
        return <InsightsPage />;
      case 'case-management':
        return <CaseManagementPage />;
      case 'support-sessions':
        return <SupportSessionsPage />;
      case 'schools':
        return <SchoolsManagementPage />;
      case 'platform-insights':
        return <PlatformInsightsPage />;
      case 'platform-config':
        return <PlatformConfigPage />;
      case 'relay-ai':
        return <RelayAiPage />;
      case 'feedback':
        return <FeedbackPage />;
      case 'settings':
        return <SettingsPage />;
      case 'dashboard':
      default:
        return <DashboardPage onNavigate={navigateWorkspace} />;
    }
  };

  return (
    <DashboardShell activeRoute={effectiveRoute} onNavigate={navigateWorkspace}>
      <AnimatePresence mode="wait">
        <motion.div
          key={`${effectiveRoute}-${permissions.role}`}
          variants={pageTransitionVariants}
          initial="initial"
          animate="animate"
          exit="exit"
        >
          {renderPage()}
        </motion.div>
      </AnimatePresence>
    </DashboardShell>
  );
}

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider>
        <AuthProvider>
          <GuestModeProvider>
            <DevPreviewProvider>
              <ApplicationRouter />
            </DevPreviewProvider>
          </GuestModeProvider>
        </AuthProvider>
      </ThemeProvider>
    </MotionConfig>
  );
}

export default App;
