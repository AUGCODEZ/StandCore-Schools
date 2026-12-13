import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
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
import { SessionLoadingScreen } from './pages/auth/SessionLoadingScreen';
import { SignInPage } from './pages/auth/SignInPage';
import type { AuthRoutePath, NavRouteId } from './types/dashboard';

// Route-level code splitting keeps /, /login, and /register?invite=... ultra-light on mobile.
const DashboardShell = lazy(() =>
  import('./components/layout/DashboardShell').then((m) => ({
    default: m.DashboardShell,
  })),
);
const AccountStatusGatePage = lazy(() =>
  import('./pages/auth/AccountStatusGatePage').then((m) => ({
    default: m.AccountStatusGatePage,
  })),
);
const ForgotPasswordPage = lazy(() =>
  import('./pages/auth/ForgotPasswordPage').then((m) => ({
    default: m.ForgotPasswordPage,
  })),
);
const ResetPasswordPage = lazy(() =>
  import('./pages/auth/ResetPasswordPage').then((m) => ({
    default: m.ResetPasswordPage,
  })),
);
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const AcademicYearsPage = lazy(() =>
  import('./pages/AcademicYearsPage').then((m) => ({
    default: m.AcademicYearsPage,
  })),
);
const AnnouncementsPage = lazy(() =>
  import('./pages/AnnouncementsPage').then((m) => ({
    default: m.AnnouncementsPage,
  })),
);
const CaseManagementPage = lazy(() =>
  import('./pages/CaseManagementPage').then((m) => ({
    default: m.CaseManagementPage,
  })),
);
const CommunityPage = lazy(() =>
  import('./pages/CommunityPage').then((m) => ({ default: m.CommunityPage })),
);
const EventsPage = lazy(() =>
  import('./pages/EventsPage').then((m) => ({ default: m.EventsPage })),
);
const FeedbackPage = lazy(() =>
  import('./pages/FeedbackPage').then((m) => ({ default: m.FeedbackPage })),
);
const GrievancesPage = lazy(() =>
  import('./pages/GrievancesPage').then((m) => ({ default: m.GrievancesPage })),
);
const InsightsPage = lazy(() =>
  import('./pages/InsightsPage').then((m) => ({ default: m.InsightsPage })),
);
const PlatformConfigPage = lazy(() =>
  import('./pages/PlatformConfigPage').then((m) => ({
    default: m.PlatformConfigPage,
  })),
);
const PlatformInsightsPage = lazy(() =>
  import('./pages/PlatformInsightsPage').then((m) => ({
    default: m.PlatformInsightsPage,
  })),
);
const PollsPage = lazy(() =>
  import('./pages/PollsPage').then((m) => ({ default: m.PollsPage })),
);
const RelayAiPage = lazy(() =>
  import('./pages/RelayAiPage').then((m) => ({ default: m.RelayAiPage })),
);
const SchoolsManagementPage = lazy(() =>
  import('./pages/SchoolsManagementPage').then((m) => ({
    default: m.SchoolsManagementPage,
  })),
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);
const SupportSessionsPage = lazy(() =>
  import('./pages/SupportSessionsPage').then((m) => ({
    default: m.SupportSessionsPage,
  })),
);
const UsersManagementPage = lazy(() =>
  import('./pages/UsersManagementPage').then((m) => ({
    default: m.UsersManagementPage,
  })),
);

function RouteSuspenseFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="space-y-4 rounded-md border border-zinc-200 bg-white p-5 dark:border-[#27272A] dark:bg-[#111113]"
    >
      <div className="flex items-center gap-2.5">
        <span
          aria-hidden="true"
          className="h-2 w-2 animate-pulse rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)]"
        />
        <span className="font-mono text-xs text-zinc-500 dark:text-[#A1A1AA]">
          Loading workspace module...
        </span>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="h-20 animate-pulse rounded-md bg-zinc-100 dark:bg-[#18181B]" />
        <div className="h-20 animate-pulse rounded-md bg-zinc-100 dark:bg-[#18181B]" />
        <div className="h-20 animate-pulse rounded-md bg-zinc-100 dark:bg-[#18181B]" />
      </div>
    </div>
  );
}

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
      <Suspense fallback={<SessionLoadingScreen />}>
        <ResetPasswordPage
          onBackToSignIn={() => navigateAuth('/login')}
          onRequestNewLink={() => navigateAuth('/forgot-password')}
        />
      </Suspense>
    );
  }

  // 3. Non-active authenticated account or suspended school states.
  if (
    authStatus === 'pending_approval' ||
    authStatus === 'suspended' ||
    authStatus === 'school_suspended' ||
    authStatus === 'inactive'
  ) {
    return (
      <Suspense fallback={<SessionLoadingScreen />}>
        <AccountStatusGatePage status={authStatus} />
      </Suspense>
    );
  }

  // 4. Unauthenticated state (unless in read-only Guest Mode or development-only preview mode).
  const canRenderWorkspace =
    isAuthenticated || isGuestMode || (IS_DEV_PREVIEW_ENABLED && isPreviewActive);

  if (!canRenderWorkspace) {
    if (authRoute === '/forgot-password') {
      return (
        <Suspense fallback={<SessionLoadingScreen />}>
          <ForgotPasswordPage onBackToSignIn={() => navigateAuth('/login')} />
        </Suspense>
      );
    }
    if (authRoute === '/reset-password') {
      return (
        <Suspense fallback={<SessionLoadingScreen />}>
          <ResetPasswordPage
            onBackToSignIn={() => navigateAuth('/login')}
            onRequestNewLink={() => navigateAuth('/forgot-password')}
          />
        </Suspense>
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
    <Suspense fallback={<SessionLoadingScreen />}>
      <DashboardShell activeRoute={effectiveRoute} onNavigate={navigateWorkspace}>
        <AnimatePresence mode="wait">
          <motion.div
            key={`${effectiveRoute}-${permissions.role}`}
            variants={pageTransitionVariants}
            initial="initial"
            animate="animate"
            exit="exit"
          >
            <Suspense fallback={<RouteSuspenseFallback />}>
              {renderPage()}
            </Suspense>
          </motion.div>
        </AnimatePresence>
      </DashboardShell>
    </Suspense>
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
