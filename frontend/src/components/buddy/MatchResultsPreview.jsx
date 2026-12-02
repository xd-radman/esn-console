/**
 * MatchResultsPreview.jsx — Phase 8.3 Temporary Match Results Preview List
 * Compact read-only verification list of saved `buddy_matches` for the active
 * cohort (Incoming ↔ Local names, compatibility `%` pill, localized reason tags,
 * locked/proposed chip) plus a summary of unmatched incoming students.
 * Replaced by the interactive `MatchBoard.jsx` + `UnmatchedDrawer.jsx` in Step 8.4.
 */

import { useId, useMemo } from 'react';
import { AlertTriangle, ArrowLeftRight, HeartHandshake, Lock } from 'lucide-react';
import { MATCH_REASON_CODES, parseMatchReason } from '../../lib/buddyMatcher.js';
import { useLang } from '../../context/LangContext.jsx';

// Maps stored reason codes to `buddy.reasons.*` i18n keys
const REASON_I18N_KEYS = {
  [MATCH_REASON_CODES.language]: 'language',
  [MATCH_REASON_CODES.languageMissing]: 'languageMissing',
  [MATCH_REASON_CODES.interestSingle]: 'interestSingle',
  [MATCH_REASON_CODES.interestsMany]: 'interestsMany',
  [MATCH_REASON_CODES.facultySame]: 'facultySame',
  [MATCH_REASON_CODES.facultyRelated]: 'facultyRelated',
  [MATCH_REASON_CODES.preferenceMatch]: 'preferenceMatch',
};

// Compatibility tier for pill colors: ESN Green >= 80, ESN Cyan 60–79, ESN Orange < 60
function getScoreTier(score) {
  const num = Number(score) || 0;
  if (num >= 80) {
    return 'high';
  }
  return num >= 60 ? 'mid' : 'low';
}

// Formats scores without trailing `.0` (e.g. `85.7`, `90`)
function formatScore(score) {
  const num = Number(score) || 0;
  return Number.isInteger(num) ? String(num) : num.toFixed(1);
}

export default function MatchResultsPreview({
  matches = [],
  participantsById,
  unmatchedIncoming = [],
  avgScore = 0,
}) {
  const { t } = useLang();
  const headingId = useId();

  // Translate a stored reason code; unknown codes fall back to their raw text
  const formatReason = (reason) => {
    const { type, value } = parseMatchReason(reason);
    const key = REASON_I18N_KEYS[type];
    if (!key) {
      return String(reason);
    }
    return t(`buddy.reasons.${key}`, { value, count: value });
  };

  // Highest-compatibility pairs first, locked pairs kept on top of equal scores
  const sortedMatches = useMemo(
    () =>
      [...matches].sort(
        (a, b) =>
          (Number(b.compatibility_score) || 0) - (Number(a.compatibility_score) || 0) ||
          (a.status === 'locked' ? -1 : 0) - (b.status === 'locked' ? -1 : 0)
      ),
    [matches]
  );

  const nameOf = (id) =>
    participantsById.get(id)?.full_name || t('buddy.results.unknownParticipant');

  return (
    <section className="bento-card buddy-results-card" aria-labelledby={headingId}>
      {/* Header with summary badges */}
      <header className="buddy-results-header">
        <div className="buddy-roster-title-group">
          <span className="buddy-roster-icon" aria-hidden="true">
            <HeartHandshake size={17} strokeWidth={1.5} />
          </span>
          <div className="buddy-roster-headings">
            <span className="mono-tag">{t('buddy.results.kicker')}</span>
            <h2 id={headingId} className="font-editorial buddy-roster-title">
              {t('buddy.results.title')}
            </h2>
          </div>
        </div>

        <div className="buddy-results-badges tabular-nums">
          <span className="font-mono-label buddy-saved-pill">
            {t('buddy.results.pairsBadge', { count: matches.length })}
          </span>
          {matches.length > 0 && (
            <span className={`font-mono-label buddy-score-pill is-${getScoreTier(avgScore)}`}>
              {t('buddy.results.avgBadge', { avg: formatScore(avgScore) })}
            </span>
          )}
          {unmatchedIncoming.length > 0 && (
            <span className="font-mono-label buddy-preview-pill is-warning">
              <AlertTriangle size={12} strokeWidth={1.5} aria-hidden="true" />
              <span>
                {t('buddy.results.unmatchedBadge', { count: unmatchedIncoming.length })}
              </span>
            </span>
          )}
        </div>
      </header>

      <div className="buddy-results-body hairline-top">
        {sortedMatches.length === 0 ? (
          <p className="buddy-roster-empty">{t('buddy.results.empty')}</p>
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-label={t('buddy.results.listLabel')}
            className="buddy-results-scroll"
          >
            <ol className="buddy-results-list">
              {sortedMatches.map((match) => {
                const incomingName = nameOf(match.incoming_student_id);
                const localName = nameOf(match.local_buddy_id);
                const reasons = Array.isArray(match.match_reasons) ? match.match_reasons : [];
                const isLocked = match.status === 'locked';

                return (
                  <li
                    key={match.id ?? `${match.incoming_student_id}_${match.local_buddy_id}`}
                    className={`buddy-result-row ${isLocked ? 'is-locked' : ''}`}
                    aria-label={t('buddy.results.pairAria', {
                      incoming: incomingName,
                      local: localName,
                    })}
                  >
                    {/* Incoming ↔ Local names */}
                    <div className="buddy-result-pair">
                      <span className="buddy-result-name">{incomingName}</span>
                      <ArrowLeftRight
                        size={14}
                        strokeWidth={1.5}
                        aria-hidden="true"
                        className="buddy-result-arrow"
                      />
                      <span className="buddy-result-name is-local">{localName}</span>
                    </div>

                    {/* Score pill + status chip */}
                    <div className="buddy-result-meta tabular-nums">
                      <span
                        className={`font-mono-label buddy-score-pill is-${getScoreTier(
                          match.compatibility_score
                        )}`}
                      >
                        {t('buddy.results.scorePill', {
                          score: formatScore(match.compatibility_score),
                        })}
                      </span>
                      <span
                        className={`font-mono-label buddy-status-chip ${
                          isLocked ? 'is-locked' : ''
                        }`}
                      >
                        {isLocked && <Lock size={11} strokeWidth={1.5} aria-hidden="true" />}
                        <span>
                          {isLocked
                            ? t('buddy.results.lockedChip')
                            : t('buddy.results.proposedChip')}
                        </span>
                      </span>
                    </div>

                    {/* Localized match reason tags */}
                    {reasons.length > 0 && (
                      <ul className="buddy-reason-tags">
                        {reasons.map((reason) => (
                          <li
                            key={reason}
                            className={`buddy-reason-tag ${
                              reason === MATCH_REASON_CODES.languageMissing ? 'is-warning' : ''
                            }`}
                          >
                            {formatReason(reason)}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ol>
          </div>
        )}

        {/* Unmatched incoming students summary */}
        {unmatchedIncoming.length > 0 && sortedMatches.length > 0 && (
          <div className="buddy-unmatched-strip" role="status">
            <p className="buddy-unmatched-title">
              <AlertTriangle size={14} strokeWidth={1.5} aria-hidden="true" />
              <span>
                {t('buddy.results.unmatchedTitle', { count: unmatchedIncoming.length })}
              </span>
            </p>
            <p className="buddy-unmatched-hint">{t('buddy.results.unmatchedHint')}</p>
            <ul className="buddy-reason-tags">
              {unmatchedIncoming.map((participant) => (
                <li key={participant.id} className="buddy-reason-tag">
                  {participant.full_name}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
