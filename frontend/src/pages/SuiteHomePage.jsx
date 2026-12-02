/**
 * SuiteHomePage.jsx — Temporary ESN Console Suite Shell (`/`)
 * Minimal Phase 7.2 entry shell welcoming the authenticated user and providing
 * quick links to accessible active modules (`/analytics` and `/buddy-matcher`).
 * Scheduled to be expanded into the full Bento Suite Launcher in Step 7.3.
 */

import { useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CircleCheck, LayoutGrid } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useLang } from '../context/LangContext.jsx';
import { MODULE_ICON_MAP, getAccessibleModules } from '../lib/modules.js';

export default function SuiteHomePage() {
  const { user, profile, roleMeta, hasPermission } = useAuth();
  const { lang, t } = useLang();

  // Keep browser tab title synchronized with active language
  useEffect(() => {
    document.title = t('suite.pageTitle');
  }, [t]);

  // Resolve active modules accessible to the signed-in user
  const accessibleModules = useMemo(
    () => getAccessibleModules(hasPermission),
    [hasPermission]
  );

  // Resolve concise first/display name for the welcome heading when available
  const googleName =
    user?.user_metadata?.full_name || user?.user_metadata?.name || '';
  const rawName = (profile?.full_name || googleName || '').trim();
  const firstName = rawName ? rawName.split(/\s+/)[0] : '';

  return (
    <main className="page-stage">
      <article className="bento-card placeholder-card">
        <header>
          <span className="mono-tag">
            <LayoutGrid size={13} strokeWidth={1.5} aria-hidden="true" />
            <span>{t('suite.homeKicker')}</span>
          </span>

          {roleMeta?.name && (
            <span className="status-badge active font-mono-label">
              <CircleCheck size={13} strokeWidth={1.5} aria-hidden="true" />
              <span>{roleMeta.name}</span>
            </span>
          )}
        </header>

        <div className="placeholder-body">
          <h1 className="font-editorial">
            {firstName
              ? t('suite.welcomeWithName', { name: firstName })
              : t('suite.welcomeTitle')}
          </h1>
          <p className="placeholder-subtitle">{t('suite.welcomeSubtitle')}</p>
        </div>

        {/* Quick module navigation links for accessible active workspaces */}
        <nav
          className="placeholder-module-links"
          aria-label={t('suite.switcherNavLabel')}
        >
          {accessibleModules.map((mod, index) => {
            const copy = mod[lang] ?? mod.en;
            const IconComponent = MODULE_ICON_MAP[mod.iconKey] ?? LayoutGrid;
            const isPrimary = index === 0;

            return (
              <Link
                key={mod.id}
                to={mod.route}
                className={`btn ${isPrimary ? 'primary' : ''}`}
              >
                <IconComponent size={16} strokeWidth={1.5} aria-hidden="true" />
                <span>{copy.title}</span>
                <ArrowRight size={15} strokeWidth={1.5} aria-hidden="true" />
              </Link>
            );
          })}
        </nav>
      </article>
    </main>
  );
}
