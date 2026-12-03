/**
 * UnmatchedDrawer.jsx — Phase 8.4 Unmatched Students & Available Buddies Panel
 * Swiss × Bento side panel (stacking below `MatchBoard.jsx` on smaller screens)
 * displaying two stacked queues for the active cohort:
 * 1. Unmatched Incoming Students (`count`): lists every incoming student not in
 *    `buddy_matches` with Languages, Faculty, Interests, and an **Assign Buddy**
 *    button that opens `SwapBuddyModal`. Shows a crisp green empty state when
 *    all incoming students are matched.
 * 2. Available Local Buddies (`count`): lists every local buddy with open
 *    capacity (`assigned < max_capacity`), showing remaining slots, Languages,
 *    and Faculty.
 */

import { useId } from 'react';
import {
  CheckCircle2,
  Globe,
  UserPlus,
  Users,
} from 'lucide-react';
import { useLang } from '../../context/LangContext.jsx';

export default function UnmatchedDrawer({
  unmatchedIncoming = [],
  availableLocals = [],
  hasIncomingRoster = false,
  canManageMatches = true,
  onAssignBuddy,
}) {
  const { t } = useLang();
  const headingId = useId();
  const incomingSubId = useId();
  const localSubId = useId();

  return (
    <aside className="bento-card buddy-unmatched-drawer" aria-labelledby={headingId}>
      {/* Drawer Header */}
      <header className="buddy-drawer-header">
        <span className="mono-tag">{t('buddy.unmatched.kicker')}</span>
        <h2 id={headingId} className="font-editorial buddy-roster-title">
          {t('buddy.unmatched.title')}
        </h2>
      </header>

      {/* Section 1: Unmatched Incoming Students */}
      <section
        className="buddy-drawer-section hairline-top"
        aria-labelledby={incomingSubId}
      >
        <h3 id={incomingSubId} className="font-mono-label buddy-drawer-subheading tabular-nums">
          <Globe size={13} strokeWidth={1.5} aria-hidden="true" />
          <span>
            {t('buddy.unmatched.incomingHeading', {
              count: unmatchedIncoming.length,
            })}
          </span>
        </h3>

        {unmatchedIncoming.length === 0 ? (
          hasIncomingRoster ? (
            <div className="buddy-all-matched-state" role="status">
              <CheckCircle2 size={18} strokeWidth={1.5} aria-hidden="true" />
              <div>
                <p className="buddy-all-matched-title">
                  {t('buddy.unmatched.allMatchedTitle')}
                </p>
                <p className="buddy-all-matched-hint">
                  {t('buddy.unmatched.allMatchedHint')}
                </p>
              </div>
            </div>
          ) : (
            <p className="buddy-drawer-empty">{t('buddy.results.empty')}</p>
          )
        ) : (
          <ul className="buddy-drawer-list">
            {unmatchedIncoming.map((student) => {
              const langs = Array.isArray(student.languages) ? student.languages : [];
              const interests = Array.isArray(student.interests)
                ? student.interests
                : [];
              const gender = String(student.gender ?? '').trim();

              return (
                <li key={student.id} className="buddy-drawer-item">
                  <div className="buddy-drawer-item-top">
                    <div className="buddy-person-name-row">
                      <span className="buddy-drawer-name">{student.full_name}</span>
                      {gender && (
                        <span className="font-mono-label buddy-gender-pill">
                          {gender}
                        </span>
                      )}
                    </div>
                    {canManageMatches && (
                      <button
                        type="button"
                        className="btn primary buddy-compact-btn"
                        aria-label={t('buddy.unmatched.assignAria', {
                          name: student.full_name,
                        })}
                        onClick={() => onAssignBuddy?.(student)}
                      >
                        <UserPlus size={13} strokeWidth={1.5} aria-hidden="true" />
                        <span>{t('buddy.unmatched.assignBtn')}</span>
                      </button>
                    )}
                  </div>

                  {student.faculty && (
                    <p className="buddy-drawer-faculty">{student.faculty}</p>
                  )}

                  {langs.length > 0 && (
                    <div className="buddy-tag-list">
                      {langs.map((langItem) => (
                        <span
                          key={langItem}
                          className="font-mono-label buddy-table-chip is-lang"
                        >
                          {langItem}
                        </span>
                      ))}
                    </div>
                  )}

                  {interests.length > 0 && (
                    <div className="buddy-tag-list">
                      {interests.slice(0, 4).map((interestItem) => (
                        <span key={interestItem} className="buddy-table-chip">
                          {interestItem}
                        </span>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Section 2: Available Local Buddies */}
      <section
        className="buddy-drawer-section hairline-top"
        aria-labelledby={localSubId}
      >
        <h3 id={localSubId} className="font-mono-label buddy-drawer-subheading tabular-nums">
          <Users size={13} strokeWidth={1.5} aria-hidden="true" />
          <span>
            {t('buddy.unmatched.localHeading', {
              count: availableLocals.length,
            })}
          </span>
        </h3>

        {availableLocals.length === 0 ? (
          <p className="buddy-drawer-empty">{t('buddy.unmatched.noAvailable')}</p>
        ) : (
          <ul className="buddy-drawer-list">
            {availableLocals.map((buddy) => {
              const langs = Array.isArray(buddy.languages) ? buddy.languages : [];
              const openSlots = buddy.remainingCapacity ?? 1;
              const gender = String(buddy.gender ?? '').trim();

              return (
                <li key={buddy.id} className="buddy-drawer-item">
                  <div className="buddy-drawer-item-top">
                    <div className="buddy-person-name-row">
                      <span className="buddy-drawer-name">{buddy.full_name}</span>
                      {gender && (
                        <span className="font-mono-label buddy-gender-pill">
                          {gender}
                        </span>
                      )}
                    </div>
                    <span className="font-mono-label buddy-preview-pill is-positive tabular-nums">
                      {openSlots === 1
                        ? t('buddy.unmatched.slotOpenOne')
                        : t('buddy.unmatched.slotsOpen', { count: openSlots })}
                    </span>
                  </div>

                  {buddy.faculty && (
                    <p className="buddy-drawer-faculty">{buddy.faculty}</p>
                  )}

                  {langs.length > 0 && (
                    <div className="buddy-tag-list">
                      {langs.map((langItem) => (
                        <span
                          key={langItem}
                          className="font-mono-label buddy-table-chip is-lang"
                        >
                          {langItem}
                        </span>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </aside>
  );
}
