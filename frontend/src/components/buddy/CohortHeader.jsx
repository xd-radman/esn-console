/**
 * CohortHeader.jsx — Buddy Matching Workspace Header & Cohort Controls
 * Displays:
 * - Left: `BUDDY MATCHING SYSTEM` mono kicker, active semester tag, Newsreader
 *   title, and concise bilingual workspace description.
 * - Right / Toolbar: Cohort `<select>` (`title · semester`), interactive Cohort
 *   Status Pill (`draft` | `active` | `archived`), primary `+ New Cohort` button,
 *   and a subtle Delete Cohort icon button wired to a lightweight native `<dialog>`
 *   confirmation modal.
 */

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Archive,
  CalendarRange,
  Check,
  ChevronDown,
  CircleCheck,
  CircleDashed,
  LoaderCircle,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useLang } from '../../context/LangContext.jsx';

const COHORT_STATUS_OPTIONS = [
  { key: 'active', Icon: CircleCheck },
  { key: 'draft', Icon: CircleDashed },
  { key: 'archived', Icon: Archive },
];

export default function CohortHeader({
  cohorts = [],
  selectedCohort = null,
  onSelectCohort,
  onUpdateStatus,
  onDeleteCohort,
  onOpenNewCohort,
  isUpdatingStatus = false,
  isDeletingCohort = false,
  canManageCohorts = true,
}) {
  const { t } = useLang();

  // Open/closed state for the status pill dropdown & Delete Cohort confirmation dialog
  const [isStatusOpen, setIsStatusOpen] = useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);

  const cohortSelectId = useId();
  const statusMenuId = useId();
  const deleteHeadingId = useId();

  const statusWrapRef = useRef(null);
  const statusTriggerRef = useRef(null);
  const deleteDialogRef = useRef(null);
  const pressedOutsideRef = useRef(false);

  // Sync Delete Cohort confirmation `<dialog>` with `isDeleteConfirmOpen`
  useEffect(() => {
    const dialog = deleteDialogRef.current;
    if (!dialog) {
      return;
    }
    if (isDeleteConfirmOpen && selectedCohort) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isDeleteConfirmOpen, selectedCohort]);

  // Dismiss status dropdown on outside pointer press or Escape
  useEffect(() => {
    if (!isStatusOpen) {
      return undefined;
    }

    const handlePointerDownOutside = (event) => {
      if (statusWrapRef.current?.contains(event.target)) {
        return;
      }
      setIsStatusOpen(false);
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setIsStatusOpen(false);
        statusTriggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDownOutside);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handlePointerDownOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isStatusOpen]);

  // Close status dropdown when keyboard focus tabs outside the pill container
  const handleStatusBlur = useCallback((event) => {
    if (
      event.relatedTarget &&
      !statusWrapRef.current?.contains(event.relatedTarget)
    ) {
      setIsStatusOpen(false);
    }
  }, []);

  // Pointer-coordinate light-dismiss fallback for the Delete Cohort `<dialog>`
  const isPointerOutsideDeleteDialog = (event) => {
    const dialog = deleteDialogRef.current;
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

  const handleDeletePointerDown = (event) => {
    if ('closedBy' in HTMLDialogElement.prototype) {
      return;
    }
    pressedOutsideRef.current = isPointerOutsideDeleteDialog(event);
  };

  const handleDeletePointerUp = (event) => {
    if ('closedBy' in HTMLDialogElement.prototype) {
      return;
    }
    if (pressedOutsideRef.current && isPointerOutsideDeleteDialog(event)) {
      deleteDialogRef.current?.close();
    }
    pressedOutsideRef.current = false;
  };

  const closeDeleteConfirm = () => {
    if (deleteDialogRef.current?.open) {
      deleteDialogRef.current.close();
      return;
    }
    setIsDeleteConfirmOpen(false);
  };

  const handleConfirmDelete = async () => {
    if (!selectedCohort || isDeletingCohort) {
      return;
    }
    const deleted = await onDeleteCohort?.(selectedCohort);
    if (deleted) {
      closeDeleteConfirm();
    }
  };

  const currentStatus = selectedCohort?.status || 'active';
  const ActiveStatusIcon =
    COHORT_STATUS_OPTIONS.find((opt) => opt.key === currentStatus)?.Icon ??
    CircleCheck;

  return (
    <>
      <section className="buddy-header hairline-bottom">
        <div className="buddy-header-inner">
          {/* Left identity & title block */}
          <div className="buddy-header-copy">
            <div className="buddy-header-tags">
              <span className="mono-tag">
                <Users size={12} strokeWidth={1.5} aria-hidden="true" />
                <span>{t('buddy.kicker')}</span>
              </span>

              {selectedCohort?.semester && (
                <span className="buddy-semester-tag font-mono-label">
                  <CalendarRange size={12} strokeWidth={1.5} aria-hidden="true" />
                  <span>{selectedCohort.semester}</span>
                </span>
              )}
            </div>

            <h1 className="font-editorial buddy-header-title">
              {t('buddy.title')}
            </h1>
            <p className="buddy-header-subtitle">{t('buddy.subtitle')}</p>
          </div>

          {/* Right controls: Cohort Selector + Status Pill + New Cohort + Delete Cohort */}
          <div className="buddy-header-controls">
            {cohorts.length > 0 && selectedCohort && (
              <>
                {/* Cohort Selector `<select>` ordered by `created_at desc` */}
                <div className="buddy-cohort-select-wrap">
                  <label htmlFor={cohortSelectId} className="visually-hidden">
                    {t('buddy.cohortSelectLabel')}
                  </label>
                  <select
                    id={cohortSelectId}
                    name="buddy-cohort-select"
                    className="buddy-cohort-select"
                    value={selectedCohort.id}
                    onChange={(event) => onSelectCohort?.(event.target.value)}
                  >
                    {cohorts.map((cohort) => (
                      <option key={cohort.id} value={cohort.id}>
                        {cohort.title} · {cohort.semester}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    size={15}
                    strokeWidth={1.5}
                    aria-hidden="true"
                    className="buddy-cohort-select-chevron"
                  />
                </div>

                {/* Cohort Status Pill: interactive dropdown if permitted, else static read-only badge */}
                <div
                  ref={statusWrapRef}
                  className={`buddy-status-pill status-${currentStatus}`}
                  onBlur={canManageCohorts ? handleStatusBlur : undefined}
                >
                  {canManageCohorts ? (
                    <>
                      <button
                        ref={statusTriggerRef}
                        type="button"
                        className="buddy-status-trigger"
                        disabled={isUpdatingStatus}
                        aria-expanded={isStatusOpen}
                        aria-controls={statusMenuId}
                        aria-label={t('buddy.statusSelectLabel', {
                          title: selectedCohort.title,
                        })}
                        onClick={() => setIsStatusOpen((prev) => !prev)}
                      >
                        <ActiveStatusIcon
                          size={13}
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                        <span className="buddy-status-label">
                          {t(`buddy.statuses.${currentStatus}`)}
                        </span>
                        <ChevronDown
                          size={13}
                          strokeWidth={1.5}
                          aria-hidden="true"
                          className="buddy-status-chevron"
                        />
                      </button>

                      {isStatusOpen && (
                        <div
                          id={statusMenuId}
                          className="buddy-status-menu bento-card elevated"
                        >
                          {COHORT_STATUS_OPTIONS.map(({ key, Icon }) => {
                            const isCurrent = key === currentStatus;
                            return (
                              <button
                                key={key}
                                type="button"
                                className={`buddy-status-option ${
                                  isCurrent ? 'is-selected' : ''
                                }`}
                                onClick={() => {
                                  setIsStatusOpen(false);
                                  if (!isCurrent) {
                                    onUpdateStatus?.(selectedCohort, key);
                                  }
                                }}
                              >
                                <Icon
                                  size={14}
                                  strokeWidth={1.5}
                                  aria-hidden="true"
                                />
                                <span>{t(`buddy.statuses.${key}`)}</span>
                                {isCurrent && (
                                  <Check
                                    size={14}
                                    strokeWidth={1.5}
                                    aria-hidden="true"
                                    className="buddy-status-option-check"
                                  />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </>
                  ) : (
                    <span className="buddy-status-trigger">
                      <ActiveStatusIcon
                        size={13}
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <span className="buddy-status-label">
                        {t(`buddy.statuses.${currentStatus}`)}
                      </span>
                    </span>
                  )}
                </div>
              </>
            )}

            {/* Primary `+ New Cohort` trigger (gated by `manage_buddy_cohorts`) */}
            {canManageCohorts && (
              <button
                type="button"
                className="btn primary buddy-new-cohort-btn"
                onClick={onOpenNewCohort}
              >
                <Plus size={15} strokeWidth={1.5} aria-hidden="true" />
                <span className="buddy-btn-label">{t('buddy.newCohortBtn')}</span>
              </button>
            )}

            {/* Subtle Delete Cohort icon button (gated by `manage_buddy_cohorts`) */}
            {canManageCohorts && selectedCohort && (
              <button
                type="button"
                className="btn ghost buddy-delete-cohort-btn"
                disabled={isDeletingCohort}
                aria-label={t('buddy.deleteCohortAria', {
                  title: selectedCohort.title,
                })}
                title={t('buddy.deleteCohortAria', {
                  title: selectedCohort.title,
                })}
                onClick={() => setIsDeleteConfirmOpen(true)}
              >
                <Trash2 size={15} strokeWidth={1.5} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Lightweight Delete Cohort Confirmation `<dialog>` */}
      {typeof document !== 'undefined' &&
        createPortal(
          <dialog
            ref={deleteDialogRef}
            className="modal-dialog modal-dialog-compact bento-card elevated"
            aria-labelledby={deleteHeadingId}
            onClose={() => setIsDeleteConfirmOpen(false)}
            onPointerDown={handleDeletePointerDown}
            onPointerUp={handleDeletePointerUp}
            {...{ closedby: 'any' }}
          >
            <header className="modal-header hairline-bottom">
              <div className="modal-header-copy">
                <span className="mono-tag danger-tag">
                  <AlertTriangle
                    size={12}
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <span>{t('buddy.modal.deleteKicker')}</span>
                </span>
                <h1
                  id={deleteHeadingId}
                  className="font-editorial modal-title"
                >
                  {t('buddy.modal.deleteTitle')}
                </h1>
                <p className="modal-subtitle">
                  {t('buddy.modal.deleteSubtitle')}
                </p>
              </div>

              <button
                type="button"
                className="btn ghost modal-close-btn"
                aria-label={t('modal.closeLabel')}
                onClick={closeDeleteConfirm}
              >
                <X size={17} strokeWidth={1.5} aria-hidden="true" />
              </button>
            </header>

            {selectedCohort && (
              <div className="modal-body">
                <div className="buddy-delete-summary">
                  <p className="buddy-delete-title">{selectedCohort.title}</p>
                  <span className="font-mono-label buddy-delete-meta">
                    <CalendarRange
                      size={13}
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    <span>{selectedCohort.semester}</span>
                  </span>
                </div>
              </div>
            )}

            {/* Safe `Cancel` receives initial `autoFocus` per destructive dialog best practice */}
            <footer className="modal-footer hairline-top">
              <button
                type="button"
                className="btn"
                autoFocus
                disabled={isDeletingCohort}
                onClick={closeDeleteConfirm}
              >
                <span>{t('modal.cancel')}</span>
              </button>

              <button
                type="button"
                className="btn danger"
                disabled={isDeletingCohort}
                onClick={handleConfirmDelete}
              >
                {isDeletingCohort ? (
                  <LoaderCircle
                    size={15}
                    strokeWidth={1.5}
                    aria-hidden="true"
                    className="auth-spinner"
                  />
                ) : (
                  <Trash2 size={15} strokeWidth={1.5} aria-hidden="true" />
                )}
                <span>
                  {isDeletingCohort
                    ? t('buddy.modal.deletingBtn')
                    : t('buddy.modal.deleteConfirmBtn')}
                </span>
              </button>
            </footer>
          </dialog>,
          document.body
        )}
    </>
  );
}
