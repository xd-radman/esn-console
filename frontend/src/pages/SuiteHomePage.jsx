/**
 * SuiteHomePage.jsx — Full-Bleed Swiss × Bento ESN Suite Launcher (`/`)
 * Central entry hub for ESN Console Suite featuring:
 * 1. Personalized Welcome Hero Bar: ESN Star mark, localized Newsreader greeting,
 *    active board role badge + suite kicker, live cross-module stat pills, and
 *    a role-gated `Team & Permissions` modal trigger (`manage_roles`).
 * 2. Active Workspaces Bento Grid: Clickable cards for every permitted module
 *    from `getAccessibleModules(hasPermission)` with live Supabase counts on
 *    both Survey & ML Analytics and Buddy Matching (`buddy_cohorts` & `buddy_matches`).
 * 3. Upcoming Suite Modules Strip: Compact 3-column hairline preview tiles for
 *    planned `comingSoon` modules (`Treasury & Budgets`, `Event Logistics`,
 *    `CM Recap Studio`).
 */

import { useEffect, useId, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  CircleCheck,
  Clock,
  FileText,
  FolderKanban,
  LayoutGrid,
  Shield,
  ShieldCheck,
  User,
} from 'lucide-react';
import { supabase } from '../lib/supabase.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useData } from '../context/DataContext.jsx';
import { useLang } from '../context/LangContext.jsx';
import {
  MODULE_ICON_MAP,
  getAccessibleModules,
  getUpcomingModules,
} from '../lib/modules.js';
import TeamPermissionsModal from '../components/shared/modals/TeamPermissionsModal.jsx';

export default function SuiteHomePage() {
  const navigate = useNavigate();
  const {
    user,
    profile,
    roleMeta,
    hasPermission,
    canViewInactiveProjects,
  } = useAuth();
  const { projects, isLoading } = useData();
  const { lang, t } = useLang();

  // Controls the portaled `Team & Permissions` dialog opened from the hero bar
  const [isTeamOpen, setIsTeamOpen] = useState(false);

  // Live Supabase counts (`buddy_cohorts` & `buddy_matches`) for the Buddy Matcher card
  const [buddyStats, setBuddyStats] = useState({
    cohortsCount: 0,
    matchesCount: 0,
  });

  const activeHeadingId = useId();
  const upcomingHeadingId = useId();

  const canManageRoles = hasPermission('manage_roles');
  const canViewAnalytics = hasPermission('view_analytics');
  const canViewBuddySystem = hasPermission('view_buddy_system');
  const hasElevatedAccess =
    hasPermission('manage_projects') ||
    hasPermission('manage_buddy_cohorts') ||
    hasPermission('manage_buddy_rosters') ||
    hasPermission('manage_buddy_matches') ||
    canManageRoles;

  // Keep browser tab title synchronized with active language on `/`
  useEffect(() => {
    document.title = t('suite.pageTitle');
  }, [t]);

  // Query live `buddy_cohorts` and `buddy_matches` totals for permitted viewers
  useEffect(() => {
    if (!supabase || !canViewBuddySystem) {
      return undefined;
    }

    let isActive = true;

    async function fetchBuddyTotals() {
      try {
        const [cohortsRes, matchesRes] = await Promise.all([
          supabase
            .from('buddy_cohorts')
            .select('id', { count: 'exact', head: true }),
          supabase
            .from('buddy_matches')
            .select('id', { count: 'exact', head: true }),
        ]);

        if (!isActive) {
          return;
        }

        setBuddyStats({
          cohortsCount: cohortsRes.error ? 0 : (cohortsRes.count ?? 0),
          matchesCount: matchesRes.error ? 0 : (matchesRes.count ?? 0),
        });
      } catch {
        if (isActive) {
          setBuddyStats({ cohortsCount: 0, matchesCount: 0 });
        }
      }
    }

    fetchBuddyTotals();

    return () => {
      isActive = false;
    };
  }, [canViewBuddySystem]);

  // Resolve permitted active modules and planned `comingSoon` modules from registry
  const accessibleModules = useMemo(
    () => getAccessibleModules(hasPermission),
    [hasPermission]
  );
  const upcomingModules = useMemo(() => getUpcomingModules(), []);

  // Filter Analytics projects using the same leadership visibility rule as `/analytics`
  const visibleProjects = useMemo(
    () =>
      projects.filter(
        (project) => project.status === 'active' || canViewInactiveProjects
      ),
    [projects, canViewInactiveProjects]
  );

  // Compute live project, session, and response totals from `DataContext`
  const analyticsStats = useMemo(() => {
    let sessionsCount = 0;
    let responsesCount = 0;

    for (const project of visibleProjects) {
      sessionsCount += project.sessionsCount ?? 0;
      responsesCount += project.responsesCount ?? 0;
    }

    return {
      projectsCount: visibleProjects.length,
      sessionsCount,
      responsesCount,
    };
  }, [visibleProjects]);

  const isHydratingAnalytics = isLoading && projects.length === 0;

  // Resolve user's full display name (profile -> Google OAuth metadata -> email prefix)
  const googleName =
    user?.user_metadata?.full_name || user?.user_metadata?.name || '';
  const emailFallback = (profile?.email || user?.email || '').split('@')[0];
  const displayName = (
    profile?.full_name ||
    googleName ||
    emailFallback ||
    ''
  ).trim();
  const roleLabel = roleMeta?.name || t('auth.roleMember');

  // Fallback card click handler preserving native link/button clicks
  const handleCardClick = (event, route) => {
    if (event.defaultPrevented) {
      return;
    }
    if (event.target.closest('a, button, select, label')) {
      return;
    }
    navigate(route);
  };

  return (
    <main className="suite-main">
      <div className="suite-shell">
        {/* 1. Personalized Welcome Hero Bar */}
        <header className="suite-hero-bar">
          <div className="suite-hero-brand">
            <img
              src="/esnstar_logo.png"
              alt=""
              width="46"
              height="46"
              className="suite-hero-logo"
            />

            <div className="suite-hero-titles">
              <h1 className="font-editorial suite-hero-title">
                {displayName
                  ? t('suite.welcomeWithName', { name: displayName })
                  : t('suite.welcomeTitle')}
              </h1>

              <div className="suite-hero-meta">
                <span
                  className={`suite-role-badge ${
                    hasElevatedAccess ? 'is-elevated' : ''
                  }`}
                >
                  {hasElevatedAccess ? (
                    <ShieldCheck size={12} strokeWidth={1.5} aria-hidden="true" />
                  ) : (
                    <User size={12} strokeWidth={1.5} aria-hidden="true" />
                  )}
                  <span className="suite-role-badge-label">{roleLabel}</span>
                </span>

                <span className="suite-hero-sep" aria-hidden="true">
                  ·
                </span>

                <span className="suite-hero-kicker">{t('suite.homeKicker')}</span>
              </div>
            </div>
          </div>

          {/* Right cluster: live cross-module stat pills + optional Team & Permissions trigger */}
          <div className="suite-hero-actions">
            <div
              className="suite-stat-pills tabular-nums"
              aria-label={t('suite.heroStatsLabel')}
            >
              <div className="suite-stat-pill is-accent">
                <LayoutGrid size={13} strokeWidth={1.5} aria-hidden="true" />
                <span className="suite-stat-label">{t('suite.statModules')}</span>
                <span className="suite-stat-value">
                  {accessibleModules.length}
                </span>
              </div>

              {canViewAnalytics && (
                <>
                  <div className="suite-stat-pill">
                    <FolderKanban size={13} strokeWidth={1.5} aria-hidden="true" />
                    <span className="suite-stat-label">{t('suite.statProjects')}</span>
                    <span className="suite-stat-value">
                      {isHydratingAnalytics ? '—' : analyticsStats.projectsCount}
                    </span>
                  </div>

                  <div className="suite-stat-pill">
                    <FileText size={13} strokeWidth={1.5} aria-hidden="true" />
                    <span className="suite-stat-label">
                      {t('suite.statResponses')}
                    </span>
                    <span className="suite-stat-value">
                      {isHydratingAnalytics ? '—' : analyticsStats.responsesCount}
                    </span>
                  </div>
                </>
              )}
            </div>

            {canManageRoles && (
              <button
                type="button"
                className="btn suite-team-btn"
                onClick={() => setIsTeamOpen(true)}
              >
                <Shield size={15} strokeWidth={1.5} aria-hidden="true" />
                <span className="suite-team-btn-label">
                  {t('team.menuLabel')}
                </span>
              </button>
            )}
          </div>
        </header>

        {/* 2. Active Workspaces Bento Tray & Clickable Module Cards */}
        <section
          className="suite-bento-tray"
          aria-labelledby={activeHeadingId}
        >
          <div className="suite-tray-header">
            <div className="suite-tray-heading">
              <div className="suite-tray-title-row">
                <h2
                  id={activeHeadingId}
                  className="font-editorial suite-section-title"
                >
                  {t('suite.activeSectionTitle')}
                </h2>
                <span className="suite-count-pill is-active tabular-nums">
                  <CircleCheck size={12} strokeWidth={1.5} aria-hidden="true" />
                  <span>
                    {t('suite.activeModulesCount', {
                      count: accessibleModules.length,
                    })}
                  </span>
                </span>
              </div>
              <p className="suite-section-subtitle">
                {t('suite.activeSectionSubtitle')}
              </p>
            </div>
          </div>

          <div className="suite-active-grid">
            {accessibleModules.map((mod) => {
              const copy = mod[lang] ?? mod.en;
              const ModIcon = MODULE_ICON_MAP[mod.iconKey] ?? LayoutGrid;
              const isAnalytics = mod.id === 'analytics';
              const isBuddyMatcher = mod.id === 'buddy_matcher';

              return (
                <article
                  key={mod.id}
                  className="suite-module-card"
                  onClick={(event) => handleCardClick(event, mod.route)}
                >
                  {/* Card Region 1: Module icon + optional NEW MODULE tag & ACTIVE status pill */}
                  <header className="suite-module-header">
                    <div className="suite-module-identity">
                      <span className="suite-module-icon" aria-hidden="true">
                        <ModIcon size={20} strokeWidth={1.5} />
                      </span>

                      {isBuddyMatcher && (
                        <span className="mono-tag suite-new-tag">
                          {t('suite.newModuleBadge')}
                        </span>
                      )}
                    </div>

                    <span className="suite-active-pill">
                      <CircleCheck
                        size={12}
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <span className="suite-pill-text">
                        {t('suite.activeBadge')}
                      </span>
                    </span>
                  </header>

                  {/* Card Region 2: Stretched-link Newsreader heading & localized Inter subtitle */}
                  <div className="suite-module-body">
                    <h3 className="font-editorial suite-module-title">
                      <Link to={mod.route} className="card-link">
                        {copy.title}
                      </Link>
                    </h3>
                    <p className="suite-module-subtitle">{copy.subtitle}</p>
                  </div>

                  {/* Card Region 3: Live Metric Footer + nudging ArrowUpRight cue */}
                  <footer className="suite-module-footer">
                    {isAnalytics ? (
                      <dl className="suite-module-metrics tabular-nums">
                        <div className="suite-metric">
                          <dt className="suite-metric-label">
                            {t('suite.metrics.projects')}
                          </dt>
                          <dd className="suite-metric-value">
                            {isHydratingAnalytics
                              ? '—'
                              : analyticsStats.projectsCount}
                          </dd>
                        </div>

                        <div className="suite-metric">
                          <dt className="suite-metric-label">
                            {t('suite.metrics.sessions')}
                          </dt>
                          <dd className="suite-metric-value">
                            {isHydratingAnalytics
                              ? '—'
                              : analyticsStats.sessionsCount}
                          </dd>
                        </div>

                        <div className="suite-metric">
                          <dt className="suite-metric-label">
                            {t('suite.metrics.responses')}
                          </dt>
                          <dd className="suite-metric-value">
                            {isHydratingAnalytics
                              ? '—'
                              : analyticsStats.responsesCount}
                          </dd>
                        </div>
                      </dl>
                    ) : isBuddyMatcher ? (
                      <dl className="suite-module-metrics tabular-nums">
                        <div className="suite-metric">
                          <dt className="suite-metric-label">
                            {t('suite.metrics.cohorts')}
                          </dt>
                          <dd className="suite-metric-value">
                            {buddyStats.cohortsCount}
                          </dd>
                        </div>

                        <div className="suite-metric">
                          <dt className="suite-metric-label">
                            {t('suite.metrics.matches')}
                          </dt>
                          <dd className="suite-metric-value">
                            {buddyStats.matchesCount}
                          </dd>
                        </div>
                      </dl>
                    ) : (
                      <span className="suite-metric-fallback font-mono-label">
                        {t('suite.openModule')}
                      </span>
                    )}

                    <span className="suite-module-cta" aria-hidden="true">
                      <ArrowUpRight size={18} strokeWidth={1.5} />
                    </span>
                  </footer>
                </article>
              );
            })}
          </div>
        </section>

        {/* 3. Upcoming Suite Modules Strip (`COMING SOON`) */}
        <section
          className="suite-upcoming-section"
          aria-labelledby={upcomingHeadingId}
        >
          <div className="suite-upcoming-header">
            <div className="suite-tray-heading">
              <div className="suite-tray-title-row">
                <h2
                  id={upcomingHeadingId}
                  className="font-editorial suite-upcoming-heading"
                >
                  {t('suite.upcomingSectionTitle')}
                </h2>
                <span className="suite-count-pill tabular-nums">
                  <span>
                    {t('suite.upcomingCount', { count: upcomingModules.length })}
                  </span>
                </span>
              </div>
              <p className="suite-upcoming-intro">
                {t('suite.upcomingSectionSubtitle')}
              </p>
            </div>
          </div>

          <div className="suite-upcoming-grid">
            {upcomingModules.map((mod) => {
              const copy = mod[lang] ?? mod.en;
              const ModIcon = MODULE_ICON_MAP[mod.iconKey] ?? LayoutGrid;

              return (
                <article
                  key={mod.id}
                  className="suite-upcoming-card"
                  aria-disabled="true"
                >
                  <header className="suite-upcoming-top">
                    <span className="suite-upcoming-icon" aria-hidden="true">
                      <ModIcon size={17} strokeWidth={1.5} />
                    </span>

                    <span className="suite-coming-soon-pill">
                      <Clock size={12} strokeWidth={1.5} aria-hidden="true" />
                      <span className="suite-pill-text">
                        {t('suite.comingSoonBadge')}
                      </span>
                    </span>
                  </header>

                  <div className="suite-upcoming-copy">
                    <h3 className="font-editorial suite-upcoming-title">
                      {copy.title}
                    </h3>
                    <p className="suite-upcoming-subtitle">{copy.subtitle}</p>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </div>

      {/* Portaled Team & Permissions modal when opened from the Suite Home hero */}
      {canManageRoles && (
        <TeamPermissionsModal
          isOpen={isTeamOpen}
          onClose={() => setIsTeamOpen(false)}
        />
      )}
    </main>
  );
}
