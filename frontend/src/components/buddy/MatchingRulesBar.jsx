/**
 * MatchingRulesBar.jsx — Phase 8.3 Compatibility Weights & Auto-Matching Controls
 * Swiss × Bento control bar mounted above the match results:
 * - 4 native range sliders (`0–100`, step `5`) for Language Overlap, Shared
 *   Interests, Faculty / Department, and Gender / Preference, each showing its
 *   live normalized percentage share in JetBrains Mono.
 * - Reset Defaults, Save Weights, and the primary Run Auto-Matching submit action.
 * - Monospace status notes for locked pairs, unsaved changes, and blocked runs.
 * State lives in `BuddyMatcherPage.jsx`; this component is purely presentational.
 */

import { useEffect, useId, useRef } from 'react';
import {
  GraduationCap,
  Heart,
  Languages,
  LoaderCircle,
  Lock,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { MATCH_WEIGHT_KEYS } from '../../lib/buddyMatcher.js';
import { useLang } from '../../context/LangContext.jsx';

// Icon per weight dimension (lucide-react 1.5px line icons)
const WEIGHT_ICONS = {
  language: Languages,
  interests: Heart,
  faculty: GraduationCap,
  preference: UserCheck,
};

export default function MatchingRulesBar({
  weights,
  onWeightChange,
  onResetWeights,
  onSaveWeights,
  onRunMatching,
  hasUnsavedChanges = false,
  isSavingWeights = false,
  isRunning = false,
  lockedCount = 0,
  hasBothRosters = false,
  canManageMatches = true,
}) {
  const { t } = useLang();
  const idPrefix = useId();
  const headingId = `${idPrefix}-heading`;

  // DOM refs per slider so the filled-track CSS variable can follow the live value
  const sliderRefs = useRef({});

  // Normalized share of each weight within the active weight sum
  const weightSum = MATCH_WEIGHT_KEYS.reduce((sum, key) => sum + (weights[key] || 0), 0);
  const shareOf = (key) =>
    weightSum > 0 ? Math.round(((weights[key] || 0) / weightSum) * 100) : 0;

  // Sync `--control-value` for WebKit/Blink filled-track rendering (no inline JSX styles)
  useEffect(() => {
    for (const key of MATCH_WEIGHT_KEYS) {
      const el = sliderRefs.current[key];
      if (el) {
        el.style.setProperty('--control-value', String(weights[key] ?? 0));
      }
    }
  }, [weights]);

  const isBusy = isRunning || isSavingWeights;
  const canRun = canManageMatches && hasBothRosters && weightSum > 0 && !isBusy;

  // Explicit submit action only (sliders never auto-run matching)
  const handleSubmit = (event) => {
    event.preventDefault();
    if (canRun) {
      onRunMatching?.();
    }
  };

  return (
    <section className="bento-card buddy-rules-bar" aria-labelledby={headingId}>
      {/* Header: icon, step tag, title & subtitle */}
      <header className="buddy-rules-header">
        <span className="buddy-step-icon" aria-hidden="true">
          <SlidersHorizontal size={18} strokeWidth={1.5} />
        </span>
        <div className="buddy-rules-copy">
          <span className="mono-tag">{t('buddy.rules.stepTag')}</span>
          <h2 id={headingId} className="font-editorial buddy-step-title">
            {t('buddy.rules.title')}
          </h2>
          <p className="buddy-step-subtitle">{t('buddy.rules.subtitle')}</p>
        </div>
      </header>

      <form
        className="buddy-rules-form"
        method="post"
        action="#"
        aria-labelledby={headingId}
        onSubmit={handleSubmit}
      >
        {/* 4 Weight Sliders (disabled in read-only mode) */}
        <fieldset className="buddy-rules-fieldset" disabled={isBusy || !canManageMatches}>
          <legend className="sr-only">{t('buddy.rules.legend')}</legend>

          <div className="buddy-rules-grid">
            {MATCH_WEIGHT_KEYS.map((key) => {
              const Icon = WEIGHT_ICONS[key];
              const sliderId = `${idPrefix}-${key}`;
              const value = weights[key] ?? 0;
              const share = shareOf(key);

              return (
                <div key={key} className="buddy-weight-field">
                  <div className="buddy-weight-field-top">
                    <label htmlFor={sliderId} className="buddy-weight-label">
                      <Icon size={14} strokeWidth={1.5} aria-hidden="true" />
                      <span>{t(`buddy.rules.fields.${key}`)}</span>
                    </label>
                    <output
                      htmlFor={sliderId}
                      className="font-mono-label buddy-weight-share tabular-nums"
                    >
                      {t('buddy.rules.shareValue', { pct: share })}
                    </output>
                  </div>

                  <input
                    ref={(el) => {
                      sliderRefs.current[key] = el;
                    }}
                    id={sliderId}
                    name={`weight_${key}`}
                    type="range"
                    min="0"
                    max="100"
                    step="5"
                    value={value}
                    className="buddy-weight-slider"
                    aria-valuetext={t('buddy.rules.valueText', { value, pct: share })}
                    onChange={(e) => onWeightChange?.(key, Number(e.target.value))}
                  />

                  <span className="font-mono-label buddy-weight-raw tabular-nums">
                    {t('buddy.rules.rawValue', { value })}
                  </span>
                </div>
              );
            })}
          </div>
        </fieldset>

        {/* Footer: status notes + actions */}
        <div className="buddy-rules-footer">
          <div className="buddy-rules-notes" aria-live="polite">
            {!canManageMatches && (
              <span className="font-mono-label buddy-rules-note">
                <Lock size={12} strokeWidth={1.5} aria-hidden="true" />
                <span>{t('buddy.readOnlyNotice')}</span>
              </span>
            )}
            {lockedCount > 0 && (
              <span className="font-mono-label buddy-rules-note">
                <Lock size={12} strokeWidth={1.5} aria-hidden="true" />
                <span>{t('buddy.rules.lockedNote', { count: lockedCount })}</span>
              </span>
            )}
            {canManageMatches && hasUnsavedChanges && (
              <span className="font-mono-label buddy-rules-note is-accent">
                {t('buddy.rules.unsavedNote')}
              </span>
            )}
            {canManageMatches && !hasBothRosters && (
              <span className="font-mono-label buddy-rules-note is-warning">
                {t('buddy.rules.emptyRosterNote')}
              </span>
            )}
            {canManageMatches && weightSum === 0 && (
              <span className="font-mono-label buddy-rules-note is-warning">
                {t('buddy.rules.zeroWeightsNote')}
              </span>
            )}
          </div>

          {canManageMatches && (
            <div className="buddy-rules-actions">
              <button
                type="button"
                className="btn buddy-compact-btn"
                disabled={isBusy}
                onClick={onResetWeights}
              >
                <RotateCcw size={14} strokeWidth={1.5} aria-hidden="true" />
                <span>{t('buddy.rules.resetBtn')}</span>
              </button>

              <button
                type="button"
                className="btn buddy-compact-btn"
                disabled={isBusy || !hasUnsavedChanges}
                onClick={onSaveWeights}
              >
                {isSavingWeights ? (
                  <LoaderCircle
                    size={14}
                    strokeWidth={1.5}
                    aria-hidden="true"
                    className="auth-spinner"
                  />
                ) : (
                  <Save size={14} strokeWidth={1.5} aria-hidden="true" />
                )}
                <span>
                  {isSavingWeights
                    ? t('buddy.rules.savingWeightsBtn')
                    : t('buddy.rules.saveWeightsBtn')}
                </span>
              </button>

              <button type="submit" className="btn primary buddy-run-btn" disabled={!canRun}>
                {isRunning ? (
                  <LoaderCircle
                    size={15}
                    strokeWidth={1.5}
                    aria-hidden="true"
                    className="auth-spinner"
                  />
                ) : (
                  <Sparkles size={15} strokeWidth={1.5} aria-hidden="true" />
                )}
                <span>
                  {isRunning ? t('buddy.rules.runningBtn') : t('buddy.rules.runBtn')}
                </span>
              </button>
            </div>
          )}
        </div>
      </form>
    </section>
  );
}
