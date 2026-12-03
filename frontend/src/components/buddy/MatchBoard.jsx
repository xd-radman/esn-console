/**
 * MatchBoard.jsx — Phase 8.4 Interactive Match Review Board
 * Full Swiss × Bento review board for inspecting and finalizing cohort matches:
 * - Toolbar: Search input (names, faculty, reason tags), status filter pills
 *   (`All` | `Locked` | `Proposed`), sort dropdown (`Highest Score` |
 *   `Lowest Score` | `Locked First` | `Incoming A–Z`), bulk **Lock All Proposed**,
 *   and **Export CSV** (`exportMatchesToCsv`).
 * - Match Cards: Side-by-side Incoming Student ↔ Local Buddy details (including
 *   gender pills when provided), live buddy load pill (`2/3`), color-coded
 *   compatibility `%` pill, status pill, localized `match_reasons` tags, and
 *   row actions (Lock/Unlock, Swap Buddy, and Unmatch).
 */

import { useCallback, useId, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Download,
  Globe,
  HeartHandshake,
  LoaderCircle,
  Lock,
  Search,
  Unlink,
  Unlock,
  Users,
} from 'lucide-react';
import {
  MATCH_REASON_CODES,
  exportMatchesToCsv,
  normalizeToken,
  parseMatchReason,
} from '../../lib/buddyMatcher.js';
import { useLang } from '../../context/LangContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';

// Maps stored `match_reasons` codes to `buddy.reasons.*` i18n keys
const REASON_I18N_KEYS = {
  [MATCH_REASON_CODES.language]: 'language',
  [MATCH_REASON_CODES.languageMissing]: 'languageMissing',
  [MATCH_REASON_CODES.interestSingle]: 'interestSingle',
  [MATCH_REASON_CODES.interestsMany]: 'interestsMany',
  [MATCH_REASON_CODES.facultySame]: 'facultySame',
  [MATCH_REASON_CODES.facultyRelated]: 'facultyRelated',
  [MATCH_REASON_CODES.preferenceMatch]: 'preferenceMatch',
};

// Compatibility tier for color-coded score pills (ESN Green / Cyan / Orange)
function getScoreTier(score) {
  const num = Number(score) || 0;
  if (num >= 80) {
    return 'high';
  }
  return num >= 60 ? 'mid' : 'low';
}

function formatScore(score) {
  const num = Number(score) || 0;
  return Number.isInteger(num) ? String(num) : num.toFixed(1);
}

export default function MatchBoard({
  cohort,
  matches = [],
  participantsById,
  avgScore = 0,
  busyMatchId = null,
  isLockingAll = false,
  canManageMatches = true,
  onToggleLock,
  onLockAllProposed,
  onOpenSwap,
  onUnmatch,
}) {
  const { t } = useLang();
  const { showToast } = useToast();

  // Toolbar filter, sort, and search state
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('scoreDesc');

  const idPrefix = useId();
  const headingId = `${idPrefix}-heading`;
  const searchId = `${idPrefix}-search`;
  const sortId = `${idPrefix}-sort`;

  // Translate stored `match_reasons` code into localized label
  const formatReason = useCallback(
    (reason) => {
      const { type, value } = parseMatchReason(reason);
      const key = REASON_I18N_KEYS[type];
      if (!key) {
        return String(reason);
      }
      return t(`buddy.reasons.${key}`, { value, count: value });
    },
    [t]
  );

  // Count locked, proposed, and per-local-buddy load across all saved matches
  const { lockedCount, proposedCount, loadByLocalId } = useMemo(() => {
    let locked = 0;
    let proposed = 0;
    const loads = new Map();

    for (const match of matches) {
      if (match.status === 'locked') {
        locked += 1;
      } else {
        proposed += 1;
      }
      loads.set(match.local_buddy_id, (loads.get(match.local_buddy_id) ?? 0) + 1);
    }

    return { lockedCount: locked, proposedCount: proposed, loadByLocalId: loads };
  }, [matches]);

  // Filter and sort matches for display
  const visibleMatches = useMemo(() => {
    const query = normalizeToken(searchQuery);

    const filtered = matches.filter((match) => {
      if (statusFilter === 'locked' && match.status !== 'locked') {
        return false;
      }
      if (statusFilter === 'proposed' && match.status === 'locked') {
        return false;
      }
      if (!query) {
        return true;
      }

      const incoming = participantsById.get(match.incoming_student_id);
      const local = participantsById.get(match.local_buddy_id);
      const reasonsText = (Array.isArray(match.match_reasons) ? match.match_reasons : [])
        .map(formatReason)
        .join(' ');

      const haystack = normalizeToken(
        [
          incoming?.full_name,
          incoming?.faculty,
          local?.full_name,
          local?.faculty,
          reasonsText,
        ].join(' ')
      );
      return haystack.includes(query);
    });

    return filtered.sort((a, b) => {
      const scoreA = Number(a.compatibility_score) || 0;
      const scoreB = Number(b.compatibility_score) || 0;
      const nameA = normalizeToken(
        participantsById.get(a.incoming_student_id)?.full_name ?? ''
      );
      const nameB = normalizeToken(
        participantsById.get(b.incoming_student_id)?.full_name ?? ''
      );

      switch (sortBy) {
        case 'scoreAsc':
          return scoreA - scoreB || nameA.localeCompare(nameB);
        case 'lockedFirst': {
          const lockDiff =
            (a.status === 'locked' ? 0 : 1) - (b.status === 'locked' ? 0 : 1);
          return lockDiff || scoreB - scoreA || nameA.localeCompare(nameB);
        }
        case 'incomingAz':
          return nameA.localeCompare(nameB) || scoreB - scoreA;
        case 'scoreDesc':
        default:
          return scoreB - scoreA || nameA.localeCompare(nameB);
      }
    });
  }, [formatReason, matches, participantsById, searchQuery, sortBy, statusFilter]);

  // Export all cohort matches to `<cohort-slug>-buddy-matches.csv`
  const handleExportCsv = () => {
    if (matches.length === 0) {
      return;
    }
    try {
      const { fileName, rowCount } = exportMatchesToCsv({
        cohort,
        matches,
        participantsById,
      });
      showToast(
        t('buddy.toasts.csvExported', { count: rowCount, file: fileName }),
        'success'
      );
    } catch (error) {
      console.error('[ESN Console] CSV export failed:', error);
      showToast(t('buddy.toasts.csvExportFailed'), 'error');
    }
  };

  const filterOptions = [
    { key: 'all', label: t('buddy.board.filterAll', { count: matches.length }) },
    { key: 'locked', label: t('buddy.board.filterLocked', { count: lockedCount }) },
    { key: 'proposed', label: t('buddy.board.filterProposed', { count: proposedCount }) },
  ];

  return (
    <section className="bento-card buddy-board-card" aria-labelledby={headingId}>
      {/* Board Header with Summary Badges & Bulk Actions */}
      <header className="buddy-board-header">
        <div className="buddy-roster-title-group">
          <span className="buddy-roster-icon" aria-hidden="true">
            <HeartHandshake size={17} strokeWidth={1.5} />
          </span>
          <div className="buddy-roster-headings">
            <div className="buddy-roster-kicker-row">
              <span className="mono-tag">{t('buddy.board.kicker')}</span>
              <span className="font-mono-label buddy-saved-pill tabular-nums">
                {t('buddy.results.pairsBadge', { count: matches.length })}
              </span>
              {matches.length > 0 && (
                <span
                  className={`font-mono-label buddy-score-pill tabular-nums is-${getScoreTier(
                    avgScore
                  )}`}
                >
                  {t('buddy.results.avgBadge', { avg: formatScore(avgScore) })}
                </span>
              )}
            </div>
            <h2 id={headingId} className="font-editorial buddy-roster-title">
              {t('buddy.board.title')}
            </h2>
          </div>
        </div>

        {/* Bulk Actions: Lock All Proposed & Export CSV (gated by `manage_buddy_matches`) */}
        {canManageMatches && (
          <div className="buddy-board-bulk-actions">
            <button
              type="button"
              className="btn buddy-compact-btn"
              disabled={proposedCount === 0 || isLockingAll}
              onClick={onLockAllProposed}
            >
              {isLockingAll ? (
                <LoaderCircle
                  size={14}
                  strokeWidth={1.5}
                  aria-hidden="true"
                  className="auth-spinner"
                />
              ) : (
                <Lock size={14} strokeWidth={1.5} aria-hidden="true" />
              )}
              <span>
                {isLockingAll
                  ? t('buddy.board.lockingAllBtn')
                  : t('buddy.board.lockAllBtn')}
              </span>
            </button>

            <button
              type="button"
              className="btn primary buddy-compact-btn"
              disabled={matches.length === 0}
              onClick={handleExportCsv}
            >
              <Download size={14} strokeWidth={1.5} aria-hidden="true" />
              <span>{t('buddy.board.exportBtn')}</span>
            </button>
          </div>
        )}
      </header>

      {/* Interactive Toolbar: Search + Controls Zone (Status Pills & Sort) */}
      {matches.length > 0 && (
        <div
          className="buddy-board-toolbar hairline-top"
          role="region"
          aria-label={t('buddy.board.toolbarLabel')}
        >
          {/* Zone 1: Full-width / flexible search input with dedicated icon wrapper */}
          <search className="buddy-search-wrap buddy-board-search">
            <label htmlFor={searchId} className="sr-only">
              {t('buddy.board.searchLabel')}
            </label>
            <div className="buddy-search-field">
              <Search
                size={15}
                strokeWidth={1.5}
                aria-hidden="true"
                className="buddy-search-icon"
              />
              <input
                id={searchId}
                name="match_board_search"
                type="search"
                className="buddy-search-input"
                placeholder={t('buddy.board.searchPlaceholder')}
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
              />
            </div>
          </search>

          {/* Zone 2: Status segmented pills + Sort select */}
          <div className="buddy-board-controls">
            <fieldset className="buddy-board-filter-fieldset">
              <legend className="sr-only">{t('buddy.board.filterLegend')}</legend>
              <div
                className="buddy-roster-filter buddy-board-status-pills tabular-nums"
                role="radiogroup"
                aria-label={t('buddy.board.filterLegend')}
              >
                {filterOptions.map((option) => {
                  const radioId = `${idPrefix}-filter-${option.key}`;
                  return (
                    <div key={option.key} className="buddy-filter-pill-option">
                      <input
                        id={radioId}
                        type="radio"
                        name={`${idPrefix}_status_filter`}
                        value={option.key}
                        checked={statusFilter === option.key}
                        onChange={() => setStatusFilter(option.key)}
                      />
                      <label htmlFor={radioId}>{option.label}</label>
                    </div>
                  );
                })}
              </div>
            </fieldset>

            <div className="buddy-board-selects">
              <div className="buddy-inline-select-group">
                <label htmlFor={sortId} className="font-mono-label">
                  {t('buddy.board.sortLabel')}
                </label>
                <select
                  id={sortId}
                  name="match_board_sort"
                  className="buddy-mapper-select buddy-toolbar-select"
                  value={sortBy}
                  onChange={(event) => setSortBy(event.target.value)}
                >
                  <option value="scoreDesc">
                    {t('buddy.board.sortOptions.scoreDesc')}
                  </option>
                  <option value="scoreAsc">
                    {t('buddy.board.sortOptions.scoreAsc')}
                  </option>
                  <option value="lockedFirst">
                    {t('buddy.board.sortOptions.lockedFirst')}
                  </option>
                  <option value="incomingAz">
                    {t('buddy.board.sortOptions.incomingAz')}
                  </option>
                </select>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Match Cards List */}
      <div className="buddy-board-body hairline-top">
        {matches.length === 0 ? (
          <p className="buddy-roster-empty">{t('buddy.results.empty')}</p>
        ) : visibleMatches.length === 0 ? (
          <p className="buddy-roster-empty">{t('buddy.board.emptyFiltered')}</p>
        ) : (
          <>
            <p className="font-mono-label buddy-board-count tabular-nums">
              {t('buddy.board.shownCount', {
                shown: visibleMatches.length,
                total: matches.length,
              })}
            </p>

            {/* Bounded vertical scroll container keeping header, toolbar & counter fixed */}
            <div
              className="buddy-match-list-scroll"
              tabIndex={0}
              role="region"
              aria-label={t('buddy.board.listLabel')}
            >
              <ol className="buddy-match-list">
              {visibleMatches.map((match) => {
                const incoming = participantsById.get(match.incoming_student_id);
                const local = participantsById.get(match.local_buddy_id);
                const incomingName =
                  incoming?.full_name || t('buddy.results.unknownParticipant');
                const localName =
                  local?.full_name || t('buddy.results.unknownParticipant');
                const incomingLangs = Array.isArray(incoming?.languages)
                  ? incoming.languages
                  : [];
                const reasons = Array.isArray(match.match_reasons)
                  ? match.match_reasons
                  : [];

                const isLocked = match.status === 'locked';
                const isRowBusy = busyMatchId === match.id || isLockingAll;
                const localUsed = loadByLocalId.get(match.local_buddy_id) ?? 1;
                const localCap = Number(local?.max_capacity) || 1;
                const incomingGender = String(incoming?.gender ?? '').trim();
                const localGender = String(local?.gender ?? '').trim();

                return (
                  <li
                    key={match.id ?? `${match.incoming_student_id}_${match.local_buddy_id}`}
                    className={`buddy-match-card ${isLocked ? 'is-locked' : ''}`}
                  >
                    {/* Card Top Strip: Compatibility %, Status Pill & Row Actions */}
                    <div className="buddy-match-card-top">
                      <div className="buddy-match-card-badges tabular-nums">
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
                          {isLocked && (
                            <Lock size={11} strokeWidth={1.5} aria-hidden="true" />
                          )}
                          <span>
                            {isLocked
                              ? t('buddy.results.lockedChip')
                              : t('buddy.results.proposedChip')}
                          </span>
                        </span>
                      </div>

                      {/* Row Actions (gated by `manage_buddy_matches`) */}
                      {canManageMatches && (
                        <div
                          className="buddy-match-actions"
                          role="group"
                          aria-label={t('buddy.board.actionsLabel', {
                            incoming: incomingName,
                            local: localName,
                          })}
                        >
                          <button
                            type="button"
                            className={`btn buddy-action-btn ${
                              isLocked ? 'is-locked-btn' : ''
                            }`}
                            disabled={isRowBusy}
                            aria-label={t(
                              isLocked
                                ? 'buddy.board.unlockAria'
                                : 'buddy.board.lockAria',
                              { incoming: incomingName, local: localName }
                            )}
                            onClick={() => onToggleLock?.(match)}
                          >
                            {isRowBusy ? (
                              <LoaderCircle
                                size={14}
                                strokeWidth={1.5}
                                aria-hidden="true"
                                className="auth-spinner"
                              />
                            ) : isLocked ? (
                              <Unlock size={14} strokeWidth={1.5} aria-hidden="true" />
                            ) : (
                              <Lock size={14} strokeWidth={1.5} aria-hidden="true" />
                            )}
                            <span>
                              {isLocked
                                ? t('buddy.board.unlockLabel')
                                : t('buddy.board.lockLabel')}
                            </span>
                          </button>

                          <button
                            type="button"
                            className="btn buddy-action-btn"
                            disabled={isRowBusy || !incoming}
                            aria-label={t('buddy.board.swapAria', {
                              incoming: incomingName,
                            })}
                            onClick={() => onOpenSwap?.(incoming, local)}
                          >
                            <ArrowLeftRight
                              size={14}
                              strokeWidth={1.5}
                              aria-hidden="true"
                            />
                            <span>{t('buddy.board.swapLabel')}</span>
                          </button>

                          <button
                            type="button"
                            className="btn buddy-action-btn is-unmatch"
                            disabled={isRowBusy}
                            aria-label={t('buddy.board.unmatchAria', {
                              incoming: incomingName,
                              local: localName,
                            })}
                            onClick={() => onUnmatch?.(match)}
                          >
                            <Unlink size={14} strokeWidth={1.5} aria-hidden="true" />
                            <span>{t('buddy.board.unmatchLabel')}</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Side-by-Side Incoming Student ↔ Local Buddy */}
                    <div className="buddy-match-sides">
                      <div className="buddy-match-person">
                        <span className="font-mono-label buddy-person-role">
                          <Globe size={12} strokeWidth={1.5} aria-hidden="true" />
                          <span>{t('buddy.board.incomingLabel')}</span>
                        </span>
                        <div className="buddy-person-name-row">
                          <p className="buddy-person-name">{incomingName}</p>
                          {incomingGender && (
                            <span className="font-mono-label buddy-gender-pill">
                              {incomingGender}
                            </span>
                          )}
                        </div>
                        <div className="buddy-person-meta">
                          {incoming?.contact ? (
                            <span className="font-mono-label buddy-contact-value tabular-nums">
                              {incoming.contact}
                            </span>
                          ) : (
                            <span className="font-mono-label buddy-missing-contact-pill">
                              <AlertTriangle
                                size={11}
                                strokeWidth={1.5}
                                aria-hidden="true"
                              />
                              <span>{t('buddy.board.noContact')}</span>
                            </span>
                          )}
                          {incoming?.faculty && (
                            <span className="buddy-person-faculty">
                              {incoming.faculty}
                            </span>
                          )}
                        </div>
                        {incomingLangs.length > 0 && (
                          <div className="buddy-tag-list">
                            {incomingLangs.map((langItem) => (
                              <span
                                key={langItem}
                                className="font-mono-label buddy-table-chip is-lang"
                              >
                                {langItem}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <span className="buddy-match-bridge" aria-hidden="true">
                        <ArrowLeftRight size={15} strokeWidth={1.5} />
                      </span>

                      <div className="buddy-match-person">
                        <div className="buddy-person-role-row">
                          <span className="font-mono-label buddy-person-role is-local">
                            <Users size={12} strokeWidth={1.5} aria-hidden="true" />
                            <span>{t('buddy.board.localLabel')}</span>
                          </span>
                          <span
                            className="font-mono-label buddy-load-pill tabular-nums"
                            title={t('buddy.board.loadTitle', {
                              used: localUsed,
                              capacity: localCap,
                            })}
                          >
                            {t('buddy.board.loadPill', {
                              used: localUsed,
                              capacity: localCap,
                            })}
                          </span>
                        </div>
                        <div className="buddy-person-name-row">
                          <p className="buddy-person-name">{localName}</p>
                          {localGender && (
                            <span className="font-mono-label buddy-gender-pill">
                              {localGender}
                            </span>
                          )}
                        </div>
                        <div className="buddy-person-meta">
                          {local?.contact ? (
                            <span className="font-mono-label buddy-contact-value tabular-nums">
                              {local.contact}
                            </span>
                          ) : (
                            <span className="font-mono-label buddy-missing-contact-pill">
                              <AlertTriangle
                                size={11}
                                strokeWidth={1.5}
                                aria-hidden="true"
                              />
                              <span>{t('buddy.board.noContact')}</span>
                            </span>
                          )}
                          {local?.faculty && (
                            <span className="buddy-person-faculty">
                              {local.faculty}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Reason Tags */}
                    {reasons.length > 0 && (
                      <ul className="buddy-reason-tags">
                        {reasons.map((reason) => (
                          <li
                            key={reason}
                            className={`buddy-reason-tag ${
                              reason === MATCH_REASON_CODES.languageMissing
                                ? 'is-warning'
                                : ''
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
          </>
        )}
      </div>
    </section>
  );
}
