/**
 * NewCohortModal.jsx — Accessible Buddy Cohort Creation Dialog
 * Portaled to `document.body` on native `<dialog>` (`showModal()`, `closedby="any"`
 * + pointer-coordinate backdrop fallback, native `Escape` dismissal).
 * Inserts a new semester wave row into `public.buddy_cohorts` with `created_by`
 * and default compatibility weights (`{ language: 30, interests: 30, faculty: 25,
 * preference: 15 }`), then closes and dispatches a bottom-right toast.
 */

import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  CircleCheck,
  CircleDashed,
  LoaderCircle,
  Plus,
  Users,
  X,
} from 'lucide-react';
import { supabase } from '../../../lib/supabase.js';
import { useAuth } from '../../../context/AuthContext.jsx';
import { useLang } from '../../../context/LangContext.jsx';
import { useToast } from '../../../context/ToastContext.jsx';

// Default compatibility scoring weights persisted on every new `buddy_cohorts` row
// eslint-disable-next-line react-refresh/only-export-components
export const DEFAULT_COHORT_WEIGHTS = {
  language: 30,
  interests: 30,
  faculty: 25,
  preference: 15,
};

export default function NewCohortModal({ isOpen, onClose, onCreated }) {
  const { user } = useAuth();
  const { t } = useLang();
  const { showToast } = useToast();

  // Controlled form inputs
  const [title, setTitle] = useState('');
  const [semester, setSemester] = useState('');
  const [initialStatus, setInitialStatus] = useState('active');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Field-level validation errors cleared on edit
  const [titleError, setTitleError] = useState('');
  const [semesterError, setSemesterError] = useState('');

  // Stable IDs for accessible label, heading, datalist, and error bindings
  const headingId = useId();
  const titleId = useId();
  const titleErrorId = useId();
  const semesterId = useId();
  const semesterListId = useId();
  const semesterErrorId = useId();

  // Refs for native `<dialog>`, validation focus routing, and backdrop dismiss fallback
  const dialogRef = useRef(null);
  const titleInputRef = useRef(null);
  const semesterInputRef = useRef(null);
  const pressedOutsideRef = useRef(false);

  // Synchronize React `isOpen` prop with native `dialog.showModal()` / `dialog.close()`
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (isOpen) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  const resetForm = () => {
    setTitle('');
    setSemester('');
    setInitialStatus('active');
    setTitleError('');
    setSemesterError('');
    setIsSubmitting(false);
  };

  const handleDialogClose = () => {
    resetForm();
    onClose?.();
  };

  const handleExplicitClose = () => {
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
    if ('closedBy' in HTMLDialogElement.prototype) {
      return;
    }
    pressedOutsideRef.current = isPointerOutsideDialog(event);
  };

  const handleDialogPointerUp = (event) => {
    if ('closedBy' in HTMLDialogElement.prototype) {
      return;
    }
    if (pressedOutsideRef.current && isPointerOutsideDialog(event)) {
      dialogRef.current?.close();
    }
    pressedOutsideRef.current = false;
  };

  // Validate inputs and insert new row into `public.buddy_cohorts`
  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    const trimmedTitle = title.trim();
    const trimmedSemester = semester.trim();

    if (!trimmedTitle) {
      setTitleError(t('buddy.modal.titleRequired'));
      titleInputRef.current?.focus();
      return;
    }

    if (!trimmedSemester) {
      setSemesterError(t('buddy.modal.semesterRequired'));
      semesterInputRef.current?.focus();
      return;
    }

    if (!supabase) {
      showToast(t('auth.missingConfig'), 'error');
      return;
    }

    setIsSubmitting(true);

    try {
      const payload = {
        title: trimmedTitle,
        semester: trimmedSemester,
        status: initialStatus === 'draft' ? 'draft' : 'active',
        weights: { ...DEFAULT_COHORT_WEIGHTS },
        created_by: user?.id ?? null,
      };

      const { data, error } = await supabase
        .from('buddy_cohorts')
        .insert(payload)
        .select('*')
        .single();

      if (error) {
        console.error('[ESN Console] Failed to create buddy cohort:', error);
        showToast(error.message || t('buddy.toasts.createFailed'), 'error');
        setIsSubmitting(false);
        return;
      }

      onCreated?.(data);
      showToast(
        t('buddy.toasts.cohortCreated', { title: data.title }),
        'success'
      );
      handleExplicitClose();
    } catch (error) {
      console.error('[ESN Console] Unexpected error creating buddy cohort:', error);
      showToast(t('buddy.toasts.createFailed'), 'error');
      setIsSubmitting(false);
    }
  };

  if (typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <dialog
      ref={dialogRef}
      className="modal-dialog bento-card elevated"
      aria-labelledby={headingId}
      onClose={handleDialogClose}
      onPointerDown={handleDialogPointerDown}
      onPointerUp={handleDialogPointerUp}
      {...{ closedby: 'any' }}
    >
      {/* Modal header with Swiss kicker, Newsreader title, and close button */}
      <header className="modal-header hairline-bottom">
        <div className="modal-header-copy">
          <span className="mono-tag">
            <Users size={12} strokeWidth={1.5} aria-hidden="true" />
            <span>{t('buddy.modal.kicker')}</span>
          </span>
          <h1 id={headingId} className="font-editorial modal-title">
            {t('buddy.modal.title')}
          </h1>
          <p className="modal-subtitle">{t('buddy.modal.subtitle')}</p>
        </div>

        <button
          type="button"
          className="btn ghost modal-close-btn"
          aria-label={t('modal.closeLabel')}
          onClick={handleExplicitClose}
        >
          <X size={17} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </header>

      {/* Controlled cohort creation form */}
      <form className="modal-form" onSubmit={handleSubmit} noValidate>
        <div className="modal-body">
          {/* 1. Cohort Title (required) */}
          <div className="form-field">
            <div className="form-label-row">
              <label htmlFor={titleId} className="form-label">
                {t('buddy.modal.titleLabel')}
              </label>
              <span className="form-badge required font-mono-label">
                {t('modal.requiredBadge')}
              </span>
            </div>
            <input
              ref={titleInputRef}
              id={titleId}
              name="cohort_title"
              type="text"
              autoFocus
              required
              disabled={isSubmitting}
              className={`form-input ${titleError ? 'is-invalid' : ''}`}
              placeholder={t('buddy.modal.titlePlaceholder')}
              value={title}
              aria-invalid={Boolean(titleError) || undefined}
              aria-describedby={titleError ? titleErrorId : undefined}
              onChange={(event) => {
                setTitle(event.target.value);
                if (titleError) {
                  setTitleError('');
                }
              }}
            />
            {titleError && (
              <p id={titleErrorId} className="form-error" role="alert">
                <AlertCircle size={14} strokeWidth={1.5} aria-hidden="true" />
                <span>{titleError}</span>
              </p>
            )}
          </div>

          {/* 2. Semester (required, with common semester autocomplete suggestions) */}
          <div className="form-field">
            <div className="form-label-row">
              <label htmlFor={semesterId} className="form-label">
                {t('buddy.modal.semesterLabel')}
              </label>
              <span className="form-badge required font-mono-label">
                {t('modal.requiredBadge')}
              </span>
            </div>
            <input
              ref={semesterInputRef}
              id={semesterId}
              name="cohort_semester"
              type="text"
              list={semesterListId}
              required
              disabled={isSubmitting}
              className={`form-input ${semesterError ? 'is-invalid' : ''}`}
              placeholder={t('buddy.modal.semesterPlaceholder')}
              value={semester}
              aria-invalid={Boolean(semesterError) || undefined}
              aria-describedby={semesterError ? semesterErrorId : undefined}
              onChange={(event) => {
                setSemester(event.target.value);
                if (semesterError) {
                  setSemesterError('');
                }
              }}
            />
            <datalist id={semesterListId}>
              <option value="Fall 2026" />
              <option value="Spring 2027" />
              <option value="Fall 2027" />
            </datalist>
            {semesterError && (
              <p id={semesterErrorId} className="form-error" role="alert">
                <AlertCircle size={14} strokeWidth={1.5} aria-hidden="true" />
                <span>{semesterError}</span>
              </p>
            )}
          </div>

          {/* 3. Initial Status (`active` | `draft`) */}
          <fieldset className="form-fieldset">
            <legend className="form-label">
              {t('buddy.modal.statusLabel')}
            </legend>

            <div className="status-choice-grid">
              <label className="status-choice active-option">
                <input
                  type="radio"
                  name="cohort_initial_status"
                  value="active"
                  className="visually-hidden"
                  checked={initialStatus === 'active'}
                  disabled={isSubmitting}
                  onChange={() => setInitialStatus('active')}
                />
                <CircleCheck size={15} strokeWidth={1.5} aria-hidden="true" />
                <span>{t('buddy.statuses.active')}</span>
              </label>

              <label className="status-choice inactive-option">
                <input
                  type="radio"
                  name="cohort_initial_status"
                  value="draft"
                  className="visually-hidden"
                  checked={initialStatus === 'draft'}
                  disabled={isSubmitting}
                  onChange={() => setInitialStatus('draft')}
                />
                <CircleDashed size={15} strokeWidth={1.5} aria-hidden="true" />
                <span>{t('buddy.statuses.draft')}</span>
              </label>
            </div>
          </fieldset>
        </div>

        {/* Modal action footer */}
        <footer className="modal-footer hairline-top">
          <button
            type="button"
            className="btn"
            disabled={isSubmitting}
            onClick={handleExplicitClose}
          >
            <span>{t('modal.cancel')}</span>
          </button>

          <button
            type="submit"
            className="btn primary"
            disabled={isSubmitting}
          >
            {isSubmitting ? (
              <LoaderCircle
                size={15}
                strokeWidth={1.5}
                aria-hidden="true"
                className="auth-spinner"
              />
            ) : (
              <Plus size={15} strokeWidth={1.5} aria-hidden="true" />
            )}
            <span>
              {isSubmitting
                ? t('buddy.modal.creatingBtn')
                : t('buddy.modal.createBtn')}
            </span>
          </button>
        </footer>
      </form>
    </dialog>,
    document.body
  );
}
