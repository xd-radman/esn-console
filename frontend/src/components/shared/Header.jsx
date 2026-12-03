/**
 * Header.jsx — Persistent Global Suite Navigation & Workspace Toolbar
 * Renders across every authenticated view:
 * - Left: ESN Star logo + Brand button (`/` Suite Home), Swiss Module Switcher
 *   dropdown (`Suite Home`, `Survey & ML Analytics`, `Buddy Matching`), plus
 *   project-scoped Analytics controls when viewing `/analytics/project/:projectId`
 *   (`All Projects` -> `/analytics`, Project Switcher `<select>`, and the
 *   `Analytics | Predictor` segmented toggle gated by `use_retention_predictor`).
 * - Right: `EN | TR` segmented language switcher, Light/Dark theme toggle, and
 *   the circular Profile button toggling `ProfilePopover` (Account Settings &
 *   Team & Permissions).
 */

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  BarChart3,
  Check,
  ChevronDown,
  Cpu,
  LayoutGrid,
  Moon,
  Sun,
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext.jsx';
import { useLang } from '../../context/LangContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useData } from '../../context/DataContext.jsx';
import {
  MODULE_ICON_MAP,
  getAccessibleModules,
  getActiveModuleByPath,
} from '../../lib/modules.js';
import ProfilePopover from './ProfilePopover.jsx';
import AccountSettingsModal from './modals/AccountSettingsModal.jsx';
import TeamPermissionsModal from './modals/TeamPermissionsModal.jsx';

/**
 * Derives a two-character uppercase monogram from a user's full name or email.
 */
function buildMonogram(fullName, email, fallback) {
  const trimmed = fullName?.trim();
  if (trimmed) {
    const parts = trimmed.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    }
    return trimmed.slice(0, 2).toUpperCase();
  }
  if (email) {
    return email.slice(0, 2).toUpperCase();
  }
  return fallback;
}

export default function Header() {
  const location = useLocation();
  const navigate = useNavigate();
  const { isDark, toggleTheme } = useTheme();
  const { lang, setLang, t } = useLang();
  const { user, profile, hasPermission, canViewInactiveProjects } = useAuth();
  const { projects } = useData();

  // Filter Project Switcher options so inactive projects are visible only to leadership
  const visibleProjects = useMemo(
    () =>
      projects.filter(
        (project) => project.status === 'active' || canViewInactiveProjects
      ),
    [projects, canViewInactiveProjects]
  );

  const canViewWorkspace = hasPermission('view_workspace');
  const canViewAnalytics = hasPermission('view_analytics');
  const canUsePredictor = hasPermission('use_retention_predictor');
  const canManageRoles = hasPermission('manage_roles');

  // Resolve active suite modules accessible to the current user and current route's module
  const accessibleModules = useMemo(
    () => getAccessibleModules(hasPermission),
    [hasPermission]
  );
  const activeModule = useMemo(
    () => getActiveModuleByPath(location.pathname),
    [location.pathname]
  );

  const googleFullName =
    user?.user_metadata?.full_name || user?.user_metadata?.name;
  const userMonogram = buildMonogram(
    profile?.full_name || googleFullName,
    profile?.email ?? user?.email,
    t('profile.monogram')
  );

  // Open/closed state for the Module Switcher, ProfilePopover, and portaled settings modals
  const [isModuleOpen, setIsModuleOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isTeamOpen, setIsTeamOpen] = useState(false);

  // Stable IDs for accessible label/control and aria-controls associations
  const moduleMenuId = useId();
  const switcherId = useId();
  const popoverId = useId();

  // Refs for outside-click exclusion, focus-out dismissal, and Escape focus restore
  const moduleAnchorRef = useRef(null);
  const moduleTriggerRef = useRef(null);
  const profileTriggerRef = useRef(null);

  // Parse `/analytics/project/:projectId` (and optional `/predictor` suffix) when inside a project
  const isAnalyticsProjectRoute =
    canViewAnalytics && location.pathname.startsWith('/analytics/project/');
  const projectMatch = isAnalyticsProjectRoute
    ? location.pathname.match(/^\/analytics\/project\/([^/]+)(\/predictor)?\/?$/)
    : null;
  const activeProjectId = projectMatch ? decodeURIComponent(projectMatch[1]) : null;
  const isPredictorView = Boolean(projectMatch?.[2]);

  // Include any custom `:projectId` URL slug in the select list so controlled value stays valid
  const hasKnownProject = visibleProjects.some((item) => item.id === activeProjectId);

  // Attach outside-pointer and Escape dismissal listeners only while Module Switcher is open
  useEffect(() => {
    if (!isModuleOpen) {
      return undefined;
    }

    const handlePointerDownOutside = (event) => {
      if (moduleAnchorRef.current?.contains(event.target)) {
        return;
      }
      setIsModuleOpen(false);
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setIsModuleOpen(false);
        moduleTriggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDownOutside);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handlePointerDownOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isModuleOpen]);

  // Close the Module Switcher when keyboard focus leaves the entire switcher container
  const handleModuleBlur = useCallback((event) => {
    if (
      event.relatedTarget &&
      !moduleAnchorRef.current?.contains(event.relatedTarget)
    ) {
      setIsModuleOpen(false);
    }
  }, []);

  const closeProfile = useCallback(() => {
    setIsProfileOpen(false);
  }, []);

  const handleOpenSettings = useCallback(() => {
    setIsProfileOpen(false);
    setIsModuleOpen(false);
    setIsSettingsOpen(true);
  }, []);

  const handleOpenTeam = useCallback(() => {
    setIsProfileOpen(false);
    setIsModuleOpen(false);
    setIsTeamOpen(true);
  }, []);

  // Brand button navigates to `/` (Suite Home) and closes any open header popovers
  const handleGoSuiteHome = () => {
    setIsModuleOpen(false);
    setIsProfileOpen(false);
    navigate('/');
  };

  // Back button inside Analytics project views returns to `/analytics`
  const handleGoAllProjects = () => {
    setIsModuleOpen(false);
    setIsProfileOpen(false);
    navigate('/analytics');
  };

  // Navigate to the newly selected project, preserving Predictor view when permitted
  const handleProjectSwitch = (event) => {
    const nextProjectId = event.target.value;
    if (nextProjectId) {
      const encoded = encodeURIComponent(nextProjectId);
      const nextPath =
        isPredictorView && canUsePredictor
          ? `/analytics/project/${encoded}/predictor`
          : `/analytics/project/${encoded}`;
      navigate(nextPath);
    }
  };

  // Resolve icon and concise label displayed inside the active Module Switcher pill
  const ActiveModuleIcon = activeModule
    ? MODULE_ICON_MAP[activeModule.iconKey] ?? LayoutGrid
    : LayoutGrid;
  const activeModulePillLabel = activeModule
    ? t(`suite.modules.${activeModule.id}.shortTitle`)
    : t('suite.homeTitle');
  const isSuiteHomeActive = location.pathname === '/';

  return (
    <header className="site-header">
      <div className="site-header-inner">
        {/* Left region: ESN Star brand (`/`), Module Switcher, + conditional Analytics project controls */}
        <div className="site-header-start">
          <button
            type="button"
            className="brand-button"
            onClick={handleGoSuiteHome}
          >
            <img
              src="/esnstar_logo.png"
              alt=""
              width="28"
              height="28"
              className="brand-logo"
            />
            <span className="brand-wordmark font-editorial">{t('brand')}</span>
          </button>

          {/* Swiss Module Switcher pill + elevated Bento dropdown for approved workspace accounts */}
          {canViewWorkspace && (
            <nav
              ref={moduleAnchorRef}
              className="module-switcher-anchor"
              aria-label={t('suite.switcherNavLabel')}
              onBlur={handleModuleBlur}
            >
              <button
                ref={moduleTriggerRef}
                type="button"
                className="module-switcher-trigger"
                aria-expanded={isModuleOpen}
                aria-controls={moduleMenuId}
                aria-label={`${t('suite.switcherLabel')}: ${activeModulePillLabel}`}
                onClick={() => {
                  setIsProfileOpen(false);
                  setIsModuleOpen((prev) => !prev);
                }}
              >
                <ActiveModuleIcon
                  size={15}
                  strokeWidth={1.5}
                  aria-hidden="true"
                  className="module-switcher-icon"
                />
                <span className="module-switcher-label">
                  {activeModulePillLabel}
                </span>
                <ChevronDown
                  size={14}
                  strokeWidth={1.5}
                  aria-hidden="true"
                  className="module-switcher-chevron"
                />
              </button>

              {isModuleOpen && (
                <div
                  id={moduleMenuId}
                  className="module-switcher-popover bento-card elevated"
                >
                  {/* Top launcher link returning to Suite Home (`/`) */}
                  <Link
                    to="/"
                    className={`module-switcher-item ${
                      isSuiteHomeActive ? 'is-active' : ''
                    }`}
                    aria-current={isSuiteHomeActive ? 'page' : undefined}
                    onClick={() => setIsModuleOpen(false)}
                  >
                    <span className="module-item-icon" aria-hidden="true">
                      <LayoutGrid size={16} strokeWidth={1.5} />
                    </span>
                    <span className="module-item-copy">
                      <span className="module-item-title">
                        {t('suite.homeTitle')}
                      </span>
                      <span className="module-item-subtitle">
                        {t('suite.homeSubtitle')}
                      </span>
                    </span>
                    {isSuiteHomeActive && (
                      <Check
                        size={15}
                        strokeWidth={1.5}
                        aria-hidden="true"
                        className="module-item-check"
                      />
                    )}
                  </Link>

                  <hr className="profile-divider" />

                  <div className="module-switcher-section">
                    <span className="font-mono-label module-switcher-heading">
                      {t('suite.modulesHeading')}
                    </span>

                    <div className="module-switcher-list">
                      {accessibleModules.map((mod) => {
                        const copy = mod[lang] ?? mod.en;
                        const ModIcon =
                          MODULE_ICON_MAP[mod.iconKey] ?? LayoutGrid;
                        const isExactPage = location.pathname === mod.route;
                        const isCurrentMod = activeModule?.id === mod.id;

                        return (
                          <Link
                            key={mod.id}
                            to={mod.route}
                            className={`module-switcher-item ${
                              isCurrentMod ? 'is-active' : ''
                            }`}
                            aria-current={
                              isExactPage
                                ? 'page'
                                : isCurrentMod
                                  ? 'true'
                                  : undefined
                            }
                            onClick={() => setIsModuleOpen(false)}
                          >
                            <span className="module-item-icon" aria-hidden="true">
                              <ModIcon size={16} strokeWidth={1.5} />
                            </span>
                            <span className="module-item-copy">
                              <span className="module-item-title">
                                {copy.title}
                              </span>
                              <span className="module-item-subtitle">
                                {copy.subtitle}
                              </span>
                            </span>
                            {isCurrentMod && (
                              <Check
                                size={15}
                                strokeWidth={1.5}
                                aria-hidden="true"
                                className="module-item-check"
                              />
                            )}
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </nav>
          )}

          {/* Project-scoped Analytics controls active whenever viewing `/analytics/project/:projectId` */}
          {canViewWorkspace && isAnalyticsProjectRoute && activeProjectId && (
            <nav
              className="dashboard-nav"
              aria-label={t('nav.controlsLabel')}
            >
              <span className="header-divider" aria-hidden="true" />

              {/* Back to All Projects (`/analytics`) button */}
              <button
                type="button"
                className="btn ghost header-back-btn"
                onClick={handleGoAllProjects}
              >
                <ArrowLeft size={15} strokeWidth={1.5} aria-hidden="true" />
                <span>{t('nav.allProjects')}</span>
              </button>

              {/* Accessible native Project Switcher select bound to live DataContext projects */}
              <div className="project-switcher-wrap">
                <label htmlFor={switcherId} className="visually-hidden">
                  {t('nav.switchProject')}
                </label>
                <select
                  id={switcherId}
                  name="project-switcher"
                  className="project-switcher-select"
                  value={activeProjectId}
                  onChange={handleProjectSwitch}
                >
                  {visibleProjects.map((project) => {
                    const copy = project[lang] ?? project.en;
                    return (
                      <option key={project.id} value={project.id}>
                        {copy.title}
                      </option>
                    );
                  })}
                  {!hasKnownProject && (
                    <option value={activeProjectId}>{activeProjectId}</option>
                  )}
                </select>
                <ChevronDown
                  size={14}
                  strokeWidth={1.5}
                  aria-hidden="true"
                  className="project-switcher-chevron"
                />
              </div>

              {/* Swiss segmented view switcher (`Analytics | Predictor`), gated by `use_retention_predictor` */}
              {canUsePredictor && (
                <div
                  className="view-switcher"
                  role="group"
                  aria-label={t('nav.viewSwitcherLabel')}
                >
                  <Link
                    to={`/analytics/project/${encodeURIComponent(activeProjectId)}`}
                    className="view-switcher-link"
                    aria-current={!isPredictorView ? 'page' : undefined}
                  >
                    <BarChart3 size={14} strokeWidth={1.5} aria-hidden="true" />
                    <span>{t('nav.analyticsTab')}</span>
                  </Link>
                  <Link
                    to={`/analytics/project/${encodeURIComponent(activeProjectId)}/predictor`}
                    className="view-switcher-link"
                    aria-current={isPredictorView ? 'page' : undefined}
                  >
                    <Cpu size={14} strokeWidth={1.5} aria-hidden="true" />
                    <span>{t('nav.predictorTab')}</span>
                  </Link>
                </div>
              )}
            </nav>
          )}
        </div>

        {/* Right region: EN | TR segmented toggle, theme toggle, and profile popover trigger */}
        <div className="site-header-end">
          {/* Segmented bilingual switcher (`EN | TR`) */}
          <div
            className="segmented-control"
            role="group"
            aria-label={t('lang.switcherLabel')}
          >
            <button
              type="button"
              aria-pressed={lang === 'en'}
              onClick={() => setLang('en')}
            >
              {t('lang.en')}
              <span className="visually-hidden"> (English)</span>
            </button>
            <button
              type="button"
              aria-pressed={lang === 'tr'}
              onClick={() => setLang('tr')}
            >
              {t('lang.tr')}
              <span className="visually-hidden"> (Türkçe)</span>
            </button>
          </div>

          {/* Light / Dark theme toggle button */}
          <button
            type="button"
            className="btn header-theme-btn"
            onClick={toggleTheme}
            aria-label={isDark ? t('theme.switchToLight') : t('theme.switchToDark')}
          >
            {isDark ? (
              <Sun size={16} strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <Moon size={16} strokeWidth={1.5} aria-hidden="true" />
            )}
            <span className="header-theme-label">
              {isDark ? t('theme.light') : t('theme.dark')}
            </span>
          </button>

          {/* Circular profile trigger + anchored ProfilePopover immediately following */}
          <div className="profile-anchor">
            <button
              ref={profileTriggerRef}
              type="button"
              className="profile-trigger"
              aria-expanded={isProfileOpen}
              aria-controls={popoverId}
              aria-label={t('profile.triggerLabel')}
              onClick={() => {
                setIsModuleOpen(false);
                setIsProfileOpen((prev) => !prev);
              }}
            >
              <span aria-hidden="true">{userMonogram}</span>
            </button>

            <ProfilePopover
              id={popoverId}
              isOpen={isProfileOpen}
              onClose={closeProfile}
              triggerRef={profileTriggerRef}
              onOpenSettings={handleOpenSettings}
              onOpenTeam={handleOpenTeam}
            />
          </div>
        </div>
      </div>

      {/* Portaled Notion-style Account Settings & Admin-only Team Permissions modals */}
      <AccountSettingsModal
        key={isSettingsOpen ? 'settings-open' : 'settings-closed'}
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
      />

      {canManageRoles && (
        <TeamPermissionsModal
          isOpen={isTeamOpen}
          onClose={() => setIsTeamOpen(false)}
        />
      )}
    </header>
  );
}
