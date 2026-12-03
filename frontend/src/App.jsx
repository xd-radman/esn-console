/**
 * App.jsx — Root ESN Suite Application Shell, Protected Routes & Legacy Redirects
 * Renders the persistent `<Header />` on authenticated routes above `<Routes>`.
 * Protects Suite Home (`/`), Survey & ML Analytics (`/analytics/*`), and Buddy
 * Matching (`/buddy-matcher`) via `ProtectedRoute`, while preserving bookmark
 * compatibility from legacy `/project/:projectId` paths.
 */

import { useEffect, useRef } from 'react';
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { LoaderCircle } from 'lucide-react';
import { useAuth } from './context/AuthContext.jsx';
import { useData } from './context/DataContext.jsx';
import { useLang } from './context/LangContext.jsx';
import { useToast } from './context/ToastContext.jsx';
import Header from './components/shared/Header.jsx';
import ErrorToast from './components/shared/ErrorToast.jsx';
import SuiteHomePage from './pages/SuiteHomePage.jsx';
import AnalyticsDirectoryPage from './pages/analytics/AnalyticsDirectoryPage.jsx';
import ProjectDashboard from './pages/analytics/ProjectDashboard.jsx';
import PredictorPage from './pages/analytics/PredictorPage.jsx';
import BuddyMatcherPage from './pages/buddy/BuddyMatcherPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import AccessPendingPage from './pages/AccessPendingPage.jsx';

/**
 * Route guard redirecting unauthenticated visitors to `/login`, rendering the
 * `AccessPendingPage` limbo screen for accounts lacking `view_workspace`, and
 * showing a centered loading card until the initial Supabase session check completes.
 */
function ProtectedRoute({ children }) {
  const { user, isLimbo, loading } = useAuth();
  const { t } = useLang();

  if (loading) {
    return (
      <main className="auth-stage">
        <div className="bento-card auth-loading-card" role="status" aria-live="polite">
          <LoaderCircle
            size={20}
            strokeWidth={1.5}
            aria-hidden="true"
            className="auth-spinner"
          />
          <span className="font-mono-label">{t('auth.checkingSession')}</span>
        </div>
      </main>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // Lock accounts without `view_workspace` out of all workspace routes until approved
  if (isLimbo) {
    return <AccessPendingPage />;
  }

  return children;
}

/**
 * Module-level permission guard redirecting unauthorized direct URL visits
 * cleanly back to `/` with a subtle bottom-right toast notification.
 */
function ModuleRouteGuard({ permission, children }) {
  const { hasPermission, loading } = useAuth();
  const { t } = useLang();
  const { showToast } = useToast();
  const notifiedRef = useRef(false);

  const isAllowed = !permission || hasPermission(permission);

  useEffect(() => {
    if (!loading && !isAllowed && !notifiedRef.current) {
      notifiedRef.current = true;
      showToast(t('buddy.accessDenied'), 'info');
    }
  }, [isAllowed, loading, showToast, t]);

  if (!loading && !isAllowed) {
    return <Navigate to="/" replace />;
  }

  return children;
}

/**
 * Redirects legacy `/project/:projectId` and `/project/:projectId/predictor`
 * bookmarks cleanly to `/analytics/project/:projectId` while preserving `:projectId`.
 */
function LegacyProjectRedirect({ suffix = '' }) {
  const { projectId } = useParams();
  const encodedId = encodeURIComponent(projectId ?? '');
  return <Navigate to={`/analytics/project/${encodedId}${suffix}`} replace />;
}

export default function App() {
  const location = useLocation();
  const { user, loading } = useAuth();
  const { actionError, dismissActionError } = useData();

  // Hide the authenticated workspace header on `/login` or before sign-in resolves
  const showHeader = !loading && Boolean(user) && location.pathname !== '/login';

  return (
    <div className="app-shell">
      {showHeader && <Header />}

      {/* Modular ESN Suite route table with auth protection & legacy redirects */}
      <Routes>
        <Route path="/login" element={<LoginPage />} />

        {/* Suite Home Launcher (`/`) */}
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <SuiteHomePage />
            </ProtectedRoute>
          }
        />

        {/* Module 1: Survey & ML Analytics (`/analytics/*`) */}
        <Route
          path="/analytics"
          element={
            <ProtectedRoute>
              <ModuleRouteGuard permission="view_analytics">
                <AnalyticsDirectoryPage />
              </ModuleRouteGuard>
            </ProtectedRoute>
          }
        />
        <Route
          path="/analytics/project/:projectId"
          element={
            <ProtectedRoute>
              <ModuleRouteGuard permission="view_analytics">
                <ProjectDashboard />
              </ModuleRouteGuard>
            </ProtectedRoute>
          }
        />
        <Route
          path="/analytics/project/:projectId/predictor"
          element={
            <ProtectedRoute>
              <ModuleRouteGuard permission="view_analytics">
                <PredictorPage />
              </ModuleRouteGuard>
            </ProtectedRoute>
          }
        />

        {/* Module 2: Buddy Matching System (`/buddy-matcher`) */}
        <Route
          path="/buddy-matcher"
          element={
            <ProtectedRoute>
              <ModuleRouteGuard permission="view_buddy_system">
                <BuddyMatcherPage />
              </ModuleRouteGuard>
            </ProtectedRoute>
          }
        />

        {/* Legacy bookmark redirects (`/project/:projectId` -> `/analytics/project/:projectId`) */}
        <Route path="/project/:projectId" element={<LegacyProjectRedirect />} />
        <Route
          path="/project/:projectId/predictor"
          element={<LegacyProjectRedirect suffix="/predictor" />}
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>

      {/* Persistent dismissible toast region for Supabase write/RLS errors */}
      <ErrorToast error={actionError} onDismiss={dismissActionError} />
    </div>
  );
}
