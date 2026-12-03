/**
 * SwapBuddyModal.jsx — Phase 8.4 Manual Buddy Swap & Assign Dialog
 * Portaled to `document.body` on native `<dialog>` (`showModal()`, `closedby="any"`
 * + pointer-coordinate backdrop fallback, native `Escape` dismissal).
 * Used for both swapping an existing match's Local Buddy and manually assigning
 * a buddy to an unmatched Incoming Student.
 * Displays the target Incoming Student's profile summary, a quick search box,
 * and the ranked candidate buddies from `getRankedCandidateBuddies`.
 * Selecting a buddy calls `onConfirmSwap(incomingId, localId, scoreResult)`
 * which upserts `public.buddy_matches` with `status: 'locked'`.
 */

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  LoaderCircle,
  Search,
  UserPlus,
  X,
} from 'lucide-react';
import {
  MATCH_REASON_CODES,
  getRankedCandidateBuddies,
  normalizeToken,
  parseMatchReason,
} from '../../../lib/buddyMatcher.js';
import { useLang } from '../../../context/LangContext.jsx';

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

export default function SwapBuddyModal({
  isOpen,
  incomingStudent = null,
  currentLocalBuddy = null,
  localBuddies = [],
  matches = [],
  weights,
  isSubmitting = false,
  onConfirmSwap,
  onClose,
}) {
  const { t } = useLang();

  // Quick search filter inside the modal
  const [searchQuery, setSearchQuery] = useState('');
  const [pendingLocalId, setPendingLocalId] = useState(null);

  const headingId = useId();
  const searchInputId = useId();
  const dialogRef = useRef(null);
  const pressedOutsideRef = useRef(false);

  const isSwapMode = Boolean(currentLocalBuddy);

  // Sync React `isOpen` with native `dialog.showModal()` / `dialog.close()`
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (isOpen && incomingStudent) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [incomingStudent, isOpen]);

  const handleDialogClose = () => {
    setSearchQuery('');
    setPendingLocalId(null);
    onClose?.();
  };

  const handleExplicitClose = () => {
    if (isSubmitting) {
      return;
    }
    if (dialogRef.current?.open) {
      dialogRef.current.close();
      return;
    }
    handleDialogClose();
  };

  // Pointer-coordinate light-dismiss fallback for browsers without `<dialog closedby>`
  const isPointerOutsideDialog = (event) => {
    const dialog = dialogRef.current;
    if (!dialog || event.target !== dialog) {
      return false;
    }
    const rect = dialog.getBoundingClientRect();
    return (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    );
  };

  const handleDialogPointerDown = (event) => {
    if ('closedBy' in HTMLDialogElement.prototype || isSubmitting) {
      return;
    }
    pressedOutsideRef.current = isPointerOutsideDialog(event);
  };

  const handleDialogPointerUp = (event) => {
    if ('closedBy' in HTMLDialogElement.prototype || isSubmitting) {
      return;
    }
    if (pressedOutsideRef.current && isPointerOutsideDialog(event)) {
      dialogRef.current?.close();
    }
    pressedOutsideRef.current = false;
  };

  // Rank all local buddies for this incoming student (excluding current buddy in swap mode)
  const rankedCandidates = useMemo(
    () =>
      getRankedCandidateBuddies({
        incoming: incomingStudent,
        localBuddies,
        matches,
        weights,
        excludeLocalId: currentLocalBuddy?.id ?? null,
      }),
    [currentLocalBuddy?.id, incomingStudent, localBuddies, matches, weights]
  );

  // Filter ranked candidates by name, faculty, or spoken language
  const filteredCandidates = useMemo(() => {
    const query = normalizeToken(searchQuery);
    if (!query) {
      return rankedCandidates;
    }
    return rankedCandidates.filter((entry) => {
      const haystack = normalizeToken(
        [
          entry.local.full_name,
          entry.local.faculty,
          ...(Array.isArray(entry.local.languages) ? entry.local.languages : []),
        ].join(' ')
      );
      return haystack.includes(query);
    });
  }, [rankedCandidates, searchQuery]);

  // Translate stored reason code into localized label
  const formatReason = (reason) => {
    const { type, value } = parseMatchReason(reason);
    const key = REASON_I18N_KEYS[type];
    if (!key) {
      return String(reason);
    }
    return t(`buddy.reasons.${key}`, { value, count: value });
  };

  // Trigger parent Supabase upsert and close dialog on success
  const handleSelectCandidate = async (candidate) => {
    if (!incomingStudent || candidate.isFull || isSubmitting) {
      return;
    }
    setPendingLocalId(candidate.local.id);
    const ok = await onConfirmSwap?.(incomingStudent.id, candidate.local.id, {
      score: candidate.score,
      reasons: candidate.reasons,
      eligible: candidate.eligible,
    });
    setPendingLocalId(null);
    if (ok) {
      handleExplicitClose();
    }
  };

  if (typeof document === 'undefined') {
    return null;
  }

  const incomingLanguages = Array.isArray(incomingStudent?.languages)
    ? incomingStudent.languages
    : [];
  const incomingInterests = Array.isArray(incomingStudent?.interests)
    ? incomingStudent.interests
    : [];

  return createPortal(
    <dialog
      ref={dialogRef}
      className="modal-dialog bento-card elevated buddy-swap-dialog"
      aria-labelledby={headingId}
      onClose={handleDialogClose}
      onPointerDown={handleDialogPointerDown}
      onPointerUp={handleDialogPointerUp}
      {...{ closedby: 'any' }}
    >
      {/* Modal Header */}
      <header className="modal-header hairline-bottom">
        <div className="modal-header-copy">
          <span className="mono-tag">
            {isSwapMode ? (
              <ArrowLeftRight size={12} strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <UserPlus size={12} strokeWidth={1.5} aria-hidden="true" />
            )}
            <span>
              {isSwapMode
                ? t('buddy.swap.kickerSwap')
                : t('buddy.swap.kickerAssign')}
            </span>
          </span>

          <h1 id={headingId} className="font-editorial modal-title">
            {incomingStudent
              ? t(isSwapMode ? 'buddy.swap.titleSwap' : 'buddy.swap.titleAssign', {
                  name: incomingStudent.full_name,
                })
              : ''}
          </h1>

          <p className="modal-subtitle">{t('buddy.swap.subtitle')}</p>
        </div>

        <button
          type="button"
          className="btn ghost modal-close-btn"
          aria-label={t('modal.closeLabel')}
          disabled={isSubmitting}
          onClick={handleExplicitClose}
        >
          <X size={17} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </header>

      {/* Modal Body: Target Incoming Profile Summary + Search + Ranked Candidates */}
      <div className="modal-body buddy-swap-body">
        {incomingStudent && (
          <section
            className="buddy-swap-profile"
            aria-label={t('buddy.swap.profileLabel')}
          >
            <div className="buddy-swap-profile-top">
              <div className="buddy-person-name-row">
                <strong className="buddy-swap-profile-name">
                  {incomingStudent.full_name}
                </strong>
                {String(incomingStudent.gender ?? '').trim() && (
                  <span className="font-mono-label buddy-gender-pill">
                    {String(incomingStudent.gender).trim()}
                  </span>
                )}
              </div>
              {currentLocalBuddy && (
                <span className="font-mono-label buddy-saved-pill">
                  {t('buddy.swap.currentBuddy', {
                    name: currentLocalBuddy.full_name,
                  })}
                </span>
              )}
            </div>

            <dl className="buddy-swap-profile-grid">
              <div>
                <dt className="font-mono-label">
                  {t('buddy.swap.profileFaculty')}
                </dt>
                <dd>
                  {incomingStudent.faculty || t('buddy.roster.missingValue')}
                </dd>
              </div>
              <div>
                <dt className="font-mono-label">
                  {t('buddy.swap.profileLanguages')}
                </dt>
                <dd>
                  {incomingLanguages.length > 0
                    ? incomingLanguages.join(', ')
                    : t('buddy.roster.missingValue')}
                </dd>
              </div>
              <div>
                <dt className="font-mono-label">
                  {t('buddy.swap.profileInterests')}
                </dt>
                <dd>
                  {incomingInterests.length > 0
                    ? incomingInterests.join(', ')
                    : t('buddy.roster.missingValue')}
                </dd>
              </div>
            </dl>
          </section>
        )}

        {/* Quick Local Buddy Search */}
        <search className="buddy-search-wrap">
          <label htmlFor={searchInputId} className="sr-only">
            {t('buddy.swap.searchLabel')}
          </label>
          <div className="buddy-search-field">
            <Search
              size={15}
              strokeWidth={1.5}
              aria-hidden="true"
              className="buddy-search-icon"
            />
            <input
              id={searchInputId}
              name="swap_candidate_search"
              type="search"
              autoFocus
              className="buddy-search-input"
              placeholder={t('buddy.swap.searchPlaceholder')}
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
            />
          </div>
        </search>

        {/* Ranked Candidate Local Buddies List */}
        {rankedCandidates.length === 0 ? (
          <p className="buddy-roster-empty">{t('buddy.swap.noBuddies')}</p>
        ) : filteredCandidates.length === 0 ? (
          <p className="buddy-roster-empty">{t('buddy.swap.emptySearch')}</p>
        ) : (
          <ul
            className="buddy-swap-list"
            aria-label={t('buddy.swap.listLabel')}
          >
            {filteredCandidates.map((candidate) => {
              const isPending = pendingLocalId === candidate.local.id;
              const isDisabled = candidate.isFull || isSubmitting;

              return (
                <li
                  key={candidate.local.id}
                  className={`buddy-swap-item ${candidate.isFull ? 'is-full' : ''} ${
                    !candidate.eligible ? 'is-ineligible' : ''
                  }`}
                >
                  <div className="buddy-swap-item-info">
                    <div className="buddy-swap-item-top">
                      <span className="buddy-swap-item-name">
                        {candidate.local.full_name}
                      </span>

                      {String(candidate.local.gender ?? '').trim() && (
                        <span className="font-mono-label buddy-gender-pill">
                          {String(candidate.local.gender).trim()}
                        </span>
                      )}

                      <span
                        className={`font-mono-label buddy-score-pill tabular-nums is-${getScoreTier(
                          candidate.score
                        )}`}
                      >
                        {t('buddy.results.scorePill', {
                          score: formatScore(candidate.score),
                        })}
                      </span>

                      <span
                        className={`font-mono-label buddy-capacity-pill tabular-nums ${
                          candidate.isFull ? 'is-full' : ''
                        }`}
                      >
                        {t('buddy.swap.slotsUsed', {
                          used: candidate.assignedCount,
                          capacity: candidate.capacity,
                        })}
                      </span>

                      {candidate.isFull && (
                        <span className="font-mono-label buddy-preview-pill is-warning">
                          {t('buddy.swap.fullPill')}
                        </span>
                      )}

                      {!candidate.isFull && !candidate.eligible && (
                        <span className="font-mono-label buddy-preview-pill is-warning">
                          <AlertTriangle
                            size={11}
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                          <span>{t('buddy.swap.noLanguagePill')}</span>
                        </span>
                      )}
                    </div>

                    <div className="buddy-swap-item-meta">
                      {candidate.local.faculty && (
                        <span>{candidate.local.faculty}</span>
                      )}
                      {candidate.sharedLanguages.length > 0 && (
                        <span className="font-mono-label buddy-swap-shared-lang">
                          {t('buddy.swap.sharedLanguages', {
                            value: candidate.sharedLanguages.join(', '),
                          })}
                        </span>
                      )}
                    </div>

                    {candidate.reasons.length > 0 && (
                      <ul className="buddy-reason-tags">
                        {candidate.reasons.map((reason) => (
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
                  </div>

                  <button
                    type="button"
                    className={`btn buddy-swap-action-btn ${
                      candidate.isFull ? '' : 'primary'
                    }`}
                    disabled={isDisabled}
                    aria-label={t('buddy.swap.assignAria', {
                      local: candidate.local.full_name,
                      incoming: incomingStudent?.full_name ?? '',
                    })}
                    onClick={() => handleSelectCandidate(candidate)}
                  >
                    {isPending ? (
                      <LoaderCircle
                        size={14}
                        strokeWidth={1.5}
                        aria-hidden="true"
                        className="auth-spinner"
                      />
                    ) : (
                      <Check size={14} strokeWidth={1.5} aria-hidden="true" />
                    )}
                    <span>
                      {isPending
                        ? t('buddy.swap.savingBtn')
                        : isSwapMode
                          ? t('buddy.swap.swapBtn')
                          : t('buddy.swap.assignBtn')}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Modal Footer */}
      <footer className="modal-footer hairline-top">
        <button
          type="button"
          className="btn"
          disabled={isSubmitting}
          onClick={handleExplicitClose}
        >
          <span>{t('modal.cancel')}</span>
        </button>
      </footer>
    </dialog>,
    document.body
  );
}
