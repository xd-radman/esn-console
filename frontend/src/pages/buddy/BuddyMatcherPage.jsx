/**
 * BuddyMatcherPage.jsx — Buddy Matching System Shell (`/buddy-matcher`)
 * Phase 7.2 Swiss × Bento placeholder workspace ready for Phase 8 implementation.
 * Enforces the `manage_buddy_matching` permission and redirects unauthorized
 * visitors cleanly back to Suite Home (`/`).
 */

import { useEffect } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ArrowLeft, BarChart3, CircleCheck, Users } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useLang } from '../../context/LangContext.jsx';

export default function BuddyMatcherPage() {
  const { hasPermission, loading } = useAuth();
  const { t } = useLang();

  const canManageBuddies = hasPermission('manage_buddy_matching');

  // Keep browser tab title localized on `/buddy-matcher`
  useEffect(() => {
    if (canManageBuddies) {
      document.title = t('suite.buddyShell.pageTitle');
    }
  }, [canManageBuddies, t]);

  // Redirect accounts lacking `manage_buddy_matching` back to Suite Home (`/`)
  if (!loading && !canManageBuddies) {
    return <Navigate to="/" replace />;
  }

  return (
    <main className="page-stage">
      <article className="bento-card placeholder-card">
        <header>
          <span className="mono-tag">
            <Users size={13} strokeWidth={1.5} aria-hidden="true" />
            <span>{t('suite.buddyShell.kicker')}</span>
          </span>

          <span className="status-badge active font-mono-label">
            <CircleCheck size={13} strokeWidth={1.5} aria-hidden="true" />
            <span>{t('suite.buddyShell.readyBadge')}</span>
          </span>
        </header>

        <div className="placeholder-body">
          <h1 className="font-editorial">{t('suite.buddyShell.title')}</h1>
          <p className="placeholder-subtitle">{t('suite.buddyShell.subtitle')}</p>
        </div>

        <footer className="hairline-top">
          <div className="placeholder-actions">
            <Link to="/" className="btn">
              <ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" />
              <span>{t('suite.buddyShell.backToSuite')}</span>
            </Link>

            <Link to="/analytics" className="btn ghost">
              <BarChart3 size={16} strokeWidth={1.5} aria-hidden="true" />
              <span>{t('suite.buddyShell.openAnalytics')}</span>
            </Link>
          </div>
        </footer>
      </article>
    </main>
  );
}
