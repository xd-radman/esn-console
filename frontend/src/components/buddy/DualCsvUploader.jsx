/**
 * DualCsvUploader.jsx — Phase 8.2 Dual-CSV Participant Uploader & Column Mapper
 * Renders a 2-column Swiss × Bento layout (stacking on tablet/mobile) with two
 * independent CSV upload cards bound to the active `buddy_cohorts` wave:
 * - Left Card: Incoming Erasmus Students (`role: 'incoming'`)
 * - Right Card: Local Buddies (`role: 'local'`)
 * Supports drag-and-drop or file picker CSV parsing via PapaParse, EN/TR header
 * auto-detection (`autoDetectBuddyMapping`), live row/warning preview, Replace vs.
 * Append roster modes, inline-confirmed Clear Roster, and `buddy_participants` CRUD.
 */

import { useCallback, useId, useMemo, useRef, useState } from 'react';
import Papa from 'papaparse';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Globe,
  LoaderCircle,
  RefreshCw,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { supabase } from '../../lib/supabase.js';
import {
  INCOMING_MAPPING_FIELDS,
  LOCAL_MAPPING_FIELDS,
  autoDetectBuddyMapping,
  mapCsvRowsToParticipants,
} from '../../lib/buddyMatcher.js';
import { useLang } from '../../context/LangContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';

/**
 * Independent CSV upload, column-mapping, and Supabase persistence card
 * for a single participant role (`'incoming'` or `'local'`).
 */
function RoleUploadCard({
  cohortId,
  role,
  savedParticipants = [],
  onParticipantsUpdated,
}) {
  const { t } = useLang();
  const { showToast } = useToast();

  const isLocal = role === 'local';
  const mappingFields = isLocal
    ? LOCAL_MAPPING_FIELDS
    : INCOMING_MAPPING_FIELDS;

  // Unique DOM IDs for accessible form/label/radio associations
  const cardIdPrefix = useId();
  const cardHeadingId = `${cardIdPrefix}-heading`;
  const fileInputId = `${cardIdPrefix}-file`;
  const replaceRadioId = `${cardIdPrefix}-mode-replace`;
  const appendRadioId = `${cardIdPrefix}-mode-append`;
  const errorAlertId = `${cardIdPrefix}-error`;

  const fileInputRef = useRef(null);

  // Staged CSV state (cleared after successful save or manual discard)
  const [stagedCsv, setStagedCsv] = useState(null);
  const [mapping, setMapping] = useState({});
  const [importMode, setImportMode] = useState('replace');
  const [isDragOver, setIsDragOver] = useState(false);
  const [parseError, setParseError] = useState('');

  // Async Supabase mutation & inline Clear Roster confirmation states
  const [isConfirmingClear, setIsConfirmingClear] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Compute current saved count & total capacity sum (for Local Buddies)
  const savedCount = savedParticipants.length;
  const savedCapacity = useMemo(() => {
    if (!isLocal) {
      return savedCount;
    }
    return savedParticipants.reduce((sum, item) => {
      const cap = Number(item.max_capacity);
      return sum + (Number.isFinite(cap) && cap > 0 ? cap : 1);
    }, 0);
  }, [isLocal, savedCount, savedParticipants]);

  // Live preview of normalized `buddy_participants` payloads & warning counts
  const preview = useMemo(() => {
    if (!stagedCsv) {
      return null;
    }
    return mapCsvRowsToParticipants(stagedCsv.rows, mapping, cohortId, role);
  }, [cohortId, mapping, role, stagedCsv]);

  // Sum of incoming buddy slots across staged Local Buddy rows
  const previewCapacity = useMemo(() => {
    if (!preview || !isLocal) {
      return 0;
    }
    return preview.participants.reduce(
      (sum, row) => sum + (Number(row.max_capacity) || 1),
      0
    );
  }, [isLocal, preview]);

  // Reset staged CSV state and native `<input type="file">` value
  const resetStagedFile = useCallback(() => {
    setStagedCsv(null);
    setMapping({});
    setImportMode('replace');
    setParseError('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, []);

  // Parse a selected or dropped `.csv` file with PapaParse (`header: true, skipEmptyLines: true`)
  const handleCsvFile = useCallback(
    async (file) => {
      if (!file) {
        return;
      }

      setParseError('');

      try {
        // Strip leading UTF-8 BOM so spreadsheet exports map the first column cleanly
        const rawText = (await file.text()).replace(/^\uFEFF/, '');
        const parsed = Papa.parse(rawText, {
          header: true,
          skipEmptyLines: true,
        });

        const headers = (parsed.meta?.fields || [])
          .map((h) => String(h ?? '').trim())
          .filter(Boolean);
        const rows = Array.isArray(parsed.data) ? parsed.data : [];

        if (headers.length === 0 || rows.length === 0) {
          setParseError(t('buddy.toasts.csvEmpty'));
          showToast(t('buddy.toasts.csvEmpty'), 'error');
          return;
        }

        const detectedMapping = autoDetectBuddyMapping(headers, role);
        setStagedCsv({
          fileName: file.name,
          headers,
          rows,
        });
        setMapping(detectedMapping);
        setImportMode('replace');
      } catch (error) {
        console.error('[ESN Console] Failed to parse buddy CSV file:', error);
        setParseError(t('buddy.toasts.csvParseError'));
        showToast(t('buddy.toasts.csvParseError'), 'error');
      }
    },
    [role, showToast, t]
  );

  const openFilePicker = () => {
    if (!isSaving && !isClearing) {
      fileInputRef.current?.click();
    }
  };

  const handleFileInputChange = (event) => {
    const selectedFile = event.target.files?.[0];
    if (selectedFile) {
      handleCsvFile(selectedFile);
    }
    // Reset input value so re-selecting the same filename still fires `onChange`
    event.target.value = '';
  };

  const handleDragOver = (event) => {
    event.preventDefault();
    if (!isDragOver) {
      setIsDragOver(true);
    }
  };

  const handleDragLeave = (event) => {
    // Only clear drag highlight when leaving the dropzone container itself
    if (!event.currentTarget.contains(event.relatedTarget)) {
      setIsDragOver(false);
    }
  };

  const handleDrop = (event) => {
    event.preventDefault();
    setIsDragOver(false);
    const droppedFile = event.dataTransfer?.files?.[0];
    if (droppedFile) {
      handleCsvFile(droppedFile);
    }
  };

  // Update a single field's CSV header mapping
  const handleMappingChange = (fieldKey, columnHeader) => {
    setMapping((prev) => ({
      ...prev,
      [fieldKey]: columnHeader,
    }));
  };

  // Permanently clear saved participants for this role in the active cohort
  const handleConfirmClearRoster = async () => {
    if (!supabase || !cohortId || isClearing) {
      return;
    }

    setIsClearing(true);
    try {
      const { error } = await supabase
        .from('buddy_participants')
        .delete()
        .eq('cohort_id', cohortId)
        .eq('role', role);

      if (error) {
        console.error('[ESN Console] Failed to clear buddy roster:', error);
        showToast(error.message || t('buddy.toasts.clearFailed'), 'error');
        return;
      }

      setIsConfirmingClear(false);
      showToast(
        t(
          isLocal
            ? 'buddy.toasts.rosterClearedLocal'
            : 'buddy.toasts.rosterClearedIncoming'
        ),
        'success'
      );
      await onParticipantsUpdated?.();
    } catch (error) {
      console.error('[ESN Console] Unexpected error clearing roster:', error);
      showToast(t('buddy.toasts.clearFailed'), 'error');
    } finally {
      setIsClearing(false);
    }
  };

  // Persist staged participants to `public.buddy_participants` (Replace or Append)
  const handleSaveToCohort = async (event) => {
    event.preventDefault();
    if (!supabase || !cohortId || !preview || isSaving) {
      return;
    }

    if (!mapping.full_name || preview.participants.length === 0) {
      setParseError(t('buddy.uploader.nameRequiredError'));
      return;
    }

    setIsSaving(true);
    setParseError('');

    try {
      // In Replace mode, delete prior participants of this role in the active cohort first
      if (importMode === 'replace') {
        const { error: deleteError } = await supabase
          .from('buddy_participants')
          .delete()
          .eq('cohort_id', cohortId)
          .eq('role', role);

        if (deleteError) {
          console.error(
            '[ESN Console] Failed to replace existing buddy roster:',
            deleteError
          );
          showToast(
            deleteError.message || t('buddy.toasts.saveFailed'),
            'error'
          );
          return;
        }
      }

      const { error: insertError } = await supabase
        .from('buddy_participants')
        .insert(preview.participants);

      if (insertError) {
        console.error(
          '[ESN Console] Failed to insert buddy participants:',
          insertError
        );
        showToast(insertError.message || t('buddy.toasts.saveFailed'), 'error');
        return;
      }

      const insertedCount = preview.participants.length;
      resetStagedFile();
      showToast(
        t(
          isLocal
            ? 'buddy.toasts.rosterSavedLocal'
            : 'buddy.toasts.rosterSavedIncoming',
          { count: insertedCount }
        ),
        'success'
      );
      await onParticipantsUpdated?.();
    } catch (error) {
      console.error('[ESN Console] Unexpected participant save error:', error);
      showToast(t('buddy.toasts.saveFailed'), 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const RoleIcon = isLocal ? Users : Globe;
  const roleLabel = isLocal
    ? t('buddy.uploader.roleLabelLocal')
    : t('buddy.uploader.roleLabelIncoming');
  const validCount = preview?.participants.length ?? 0;
  const canSubmit =
    Boolean(stagedCsv && mapping.full_name && validCount > 0) &&
    !isSaving &&
    !isClearing;

  return (
    <article className="bento-card buddy-upload-card">
      {/* Card Top Row: Role Icon, Step Kicker, Saved Count Pill & Clear Roster Action */}
      <header className="buddy-upload-header">
        <div className="buddy-upload-identity">
          <span
            className={`buddy-upload-icon ${isLocal ? 'is-local' : 'is-incoming'}`}
            aria-hidden="true"
          >
            <RoleIcon size={18} strokeWidth={1.5} />
          </span>

          <div className="buddy-upload-kicker-group">
            <span className="mono-tag">
              {isLocal
                ? t('buddy.uploader.localKicker')
                : t('buddy.uploader.incomingKicker')}
            </span>
            <span className="font-mono-label buddy-saved-pill tabular-nums">
              {isLocal
                ? t('buddy.uploader.savedLocalSummary', {
                    count: savedCount,
                    capacity: savedCapacity,
                  })
                : t('buddy.uploader.savedIncomingCount', {
                    count: savedCount,
                  })}
            </span>
          </div>
        </div>

        {/* Subtle Clear Roster trigger when saved rows exist for this role */}
        {savedCount > 0 && !isConfirmingClear && (
          <button
            type="button"
            className="btn buddy-clear-trigger"
            disabled={isSaving || isClearing}
            onClick={() => setIsConfirmingClear(true)}
          >
            <Trash2 size={14} strokeWidth={1.5} aria-hidden="true" />
            <span>{t('buddy.uploader.clearRosterBtn')}</span>
          </button>
        )}
      </header>

      {/* Inline Clear Roster Confirmation Strip */}
      {savedCount > 0 && isConfirmingClear && (
        <div
          className="buddy-clear-confirm"
          role="region"
          aria-live="polite"
        >
          <span className="buddy-clear-prompt">
            <AlertTriangle size={15} strokeWidth={1.5} aria-hidden="true" />
            <span>
              {t('buddy.uploader.clearConfirmPrompt', { count: savedCount })}
            </span>
          </span>

          <div className="buddy-clear-actions">
            <button
              type="button"
              className="btn"
              disabled={isClearing}
              onClick={() => setIsConfirmingClear(false)}
            >
              <span>{t('buddy.uploader.cancelClearBtn')}</span>
            </button>

            <button
              type="button"
              className="btn danger"
              disabled={isClearing}
              onClick={handleConfirmClearRoster}
            >
              {isClearing ? (
                <LoaderCircle
                  size={14}
                  strokeWidth={1.5}
                  aria-hidden="true"
                  className="auth-spinner"
                />
              ) : (
                <Trash2 size={14} strokeWidth={1.5} aria-hidden="true" />
              )}
              <span>
                {isClearing
                  ? t('buddy.uploader.clearingBtn')
                  : t('buddy.uploader.confirmClearBtn')}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Editorial Heading & Subtitle */}
      <div className="buddy-upload-copy">
        <h2 id={cardHeadingId} className="font-editorial buddy-upload-title">
          {isLocal
            ? t('buddy.uploader.localTitle')
            : t('buddy.uploader.incomingTitle')}
        </h2>
        <p className="buddy-upload-subtitle">
          {isLocal
            ? t('buddy.uploader.localSubtitle')
            : t('buddy.uploader.incomingSubtitle')}
        </p>
      </div>

      {/* Hidden native CSV file picker triggered via `fileInputRef` */}
      <input
        ref={fileInputRef}
        id={fileInputId}
        name={`csv_file_${role}`}
        type="file"
        accept=".csv,text/csv"
        className="buddy-file-input-hidden"
        onChange={handleFileInputChange}
      />

      {/* Empty Dropzone vs. Staged CSV Mapper + Live Preview Form */}
      {!stagedCsv ? (
        <div
          className={`buddy-dropzone ${isDragOver ? 'is-dragover' : ''}`}
          onClick={openFilePicker}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          <span className="buddy-dropzone-icon" aria-hidden="true">
            <Upload size={20} strokeWidth={1.5} />
          </span>

          <p className="buddy-dropzone-title">{t('buddy.uploader.dropTitle')}</p>
          <p className="buddy-dropzone-hint">
            {isLocal
              ? t('buddy.uploader.dropHintLocal')
              : t('buddy.uploader.dropHintIncoming')}
          </p>

          <button
            type="button"
            className="btn buddy-dropzone-btn"
            disabled={isSaving || isClearing}
            onClick={(event) => {
              event.stopPropagation();
              openFilePicker();
            }}
          >
            <FileSpreadsheet size={15} strokeWidth={1.5} aria-hidden="true" />
            <span>{t('buddy.uploader.chooseFileBtn')}</span>
          </button>

          {parseError && (
            <p id={errorAlertId} className="buddy-inline-error" role="alert">
              <AlertTriangle size={14} strokeWidth={1.5} aria-hidden="true" />
              <span>{parseError}</span>
            </p>
          )}
        </div>
      ) : (
        <form
          className="buddy-staged-form"
          method="post"
          action="#"
          aria-labelledby={cardHeadingId}
          onSubmit={handleSaveToCohort}
          noValidate
        >
          {/* Staged File Pill Bar with Replace / Discard controls */}
          <div
            className={`buddy-staged-filebar ${isDragOver ? 'is-dragover' : ''}`}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
          >
            <div className="buddy-staged-fileinfo">
              <FileSpreadsheet
                size={16}
                strokeWidth={1.5}
                aria-hidden="true"
                className="buddy-staged-fileicon"
              />
              <div className="buddy-staged-filetext">
                <span className="buddy-staged-filename" title={stagedCsv.fileName}>
                  {stagedCsv.fileName}
                </span>
                <span className="font-mono-label buddy-staged-filemeta tabular-nums">
                  {t('buddy.uploader.fileRowsMeta', {
                    rows: stagedCsv.rows.length,
                    cols: stagedCsv.headers.length,
                  })}
                </span>
              </div>
            </div>

            <div className="buddy-staged-fileactions">
              <button
                type="button"
                className="btn buddy-compact-btn"
                disabled={isSaving}
                onClick={(event) => {
                  event.stopPropagation();
                  openFilePicker();
                }}
              >
                <RefreshCw size={13} strokeWidth={1.5} aria-hidden="true" />
                <span>{t('buddy.uploader.replaceFileBtn')}</span>
              </button>

              <button
                type="button"
                className="btn buddy-compact-btn"
                disabled={isSaving}
                onClick={resetStagedFile}
              >
                <X size={14} strokeWidth={1.5} aria-hidden="true" />
                <span>{t('buddy.uploader.discardFileBtn')}</span>
              </button>
            </div>
          </div>

          {/* Flexible Column Mapper Fieldset */}
          <fieldset className="buddy-mapper-fieldset">
            <legend className="font-mono-label buddy-mapper-legend">
              {t('buddy.uploader.mapperLegend')}
            </legend>
            <p className="buddy-mapper-hint">{t('buddy.uploader.mapperHint')}</p>

            <div className="buddy-mapper-grid">
              {mappingFields.map((fieldKey) => {
                const selectId = `${cardIdPrefix}-map-${fieldKey}`;
                const isRequired = fieldKey === 'full_name';
                const currentValue = mapping[fieldKey] ?? '';
                const isMissingRequired = isRequired && !currentValue;

                return (
                  <div key={fieldKey} className="buddy-mapper-field">
                    <label
                      htmlFor={selectId}
                      className="buddy-mapper-label"
                    >
                      <span>{t(`buddy.uploader.fields.${fieldKey}`)}</span>
                      {isRequired && (
                        <span className="font-mono-label buddy-required-pill">
                          {t('buddy.uploader.requiredBadge')}
                        </span>
                      )}
                    </label>

                    <select
                      id={selectId}
                      name={`map_${fieldKey}`}
                      className={`buddy-mapper-select ${
                        isMissingRequired ? 'is-invalid' : ''
                      }`}
                      value={currentValue}
                      required={isRequired}
                      aria-invalid={isMissingRequired ? 'true' : undefined}
                      disabled={isSaving}
                      onChange={(e) =>
                        handleMappingChange(fieldKey, e.target.value)
                      }
                    >
                      <option value="">{t('buddy.uploader.notMapped')}</option>
                      {stagedCsv.headers.map((headerName) => (
                        <option key={headerName} value={headerName}>
                          {headerName}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          </fieldset>

          {/* Live Preview Summary & Amber Data-Quality Warnings */}
          {preview && (
            <div
              className="buddy-preview-box tabular-nums"
              aria-live="polite"
            >
              <span className="font-mono-label buddy-preview-heading">
                {t('buddy.uploader.previewHeading')}
              </span>

              <div className="buddy-preview-pills">
                <span
                  className={`font-mono-label buddy-preview-pill ${
                    validCount > 0 ? 'is-positive' : 'is-muted'
                  }`}
                >
                  <CheckCircle2
                    size={13}
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <span>
                    {t('buddy.uploader.validRowsBadge', { count: validCount })}
                  </span>
                </span>

                {isLocal && validCount > 0 && (
                  <span className="font-mono-label buddy-preview-pill is-accent">
                    <Users size={13} strokeWidth={1.5} aria-hidden="true" />
                    <span>
                      {t('buddy.uploader.previewCapacityBadge', {
                        capacity: previewCapacity,
                      })}
                    </span>
                  </span>
                )}

                {preview.skippedCount > 0 && (
                  <span className="font-mono-label buddy-preview-pill is-muted">
                    <span>
                      {t('buddy.uploader.skippedRowsBadge', {
                        count: preview.skippedCount,
                      })}
                    </span>
                  </span>
                )}

                {preview.missingContactCount > 0 && (
                  <span className="font-mono-label buddy-preview-pill is-warning">
                    <AlertTriangle
                      size={13}
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    <span>
                      {t('buddy.uploader.missingContactWarning', {
                        count: preview.missingContactCount,
                      })}
                    </span>
                  </span>
                )}

                {preview.missingLanguageCount > 0 && (
                  <span className="font-mono-label buddy-preview-pill is-warning">
                    <AlertTriangle
                      size={13}
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    <span>
                      {t('buddy.uploader.missingLanguageWarning', {
                        count: preview.missingLanguageCount,
                      })}
                    </span>
                  </span>
                )}
              </div>

              {(!mapping.full_name || validCount === 0) && (
                <p className="buddy-inline-error" role="alert">
                  <AlertTriangle
                    size={14}
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <span>{t('buddy.uploader.nameRequiredError')}</span>
                </p>
              )}
            </div>
          )}

          {/* Import Mode Radio Group: Replace (default) vs. Append */}
          <fieldset className="buddy-import-fieldset">
            <legend className="font-mono-label buddy-mapper-legend">
              {t('buddy.uploader.importModeLegend')}
            </legend>

            <div className="buddy-import-modes">
              <div
                className={`buddy-mode-option ${
                  importMode === 'replace' ? 'is-selected' : ''
                }`}
              >
                <input
                  id={replaceRadioId}
                  type="radio"
                  name={`import_mode_${role}`}
                  value="replace"
                  checked={importMode === 'replace'}
                  disabled={isSaving}
                  onChange={() => setImportMode('replace')}
                />
                <label htmlFor={replaceRadioId} className="buddy-mode-label">
                  <span className="buddy-mode-title">
                    {t('buddy.uploader.modeReplace')}
                  </span>
                  <span className="buddy-mode-hint">
                    {t('buddy.uploader.modeReplaceHint', { role: roleLabel })}
                  </span>
                </label>
              </div>

              <div
                className={`buddy-mode-option ${
                  importMode === 'append' ? 'is-selected' : ''
                }`}
              >
                <input
                  id={appendRadioId}
                  type="radio"
                  name={`import_mode_${role}`}
                  value="append"
                  checked={importMode === 'append'}
                  disabled={isSaving}
                  onChange={() => setImportMode('append')}
                />
                <label htmlFor={appendRadioId} className="buddy-mode-label">
                  <span className="buddy-mode-title">
                    {t('buddy.uploader.modeAppend')}
                  </span>
                  <span className="buddy-mode-hint">
                    {t('buddy.uploader.modeAppendHint')}
                  </span>
                </label>
              </div>
            </div>
          </fieldset>

          {parseError && (
            <p id={errorAlertId} className="buddy-inline-error" role="alert">
              <AlertTriangle size={14} strokeWidth={1.5} aria-hidden="true" />
              <span>{parseError}</span>
            </p>
          )}

          {/* Primary Save to Cohort Submit Button */}
          <div className="buddy-upload-footer">
            <button
              type="submit"
              className="btn primary buddy-save-btn tabular-nums"
              disabled={!canSubmit}
            >
              {isSaving ? (
                <LoaderCircle
                  size={15}
                  strokeWidth={1.5}
                  aria-hidden="true"
                  className="auth-spinner"
                />
              ) : (
                <Upload size={15} strokeWidth={1.5} aria-hidden="true" />
              )}
              <span>
                {isSaving
                  ? t('buddy.uploader.savingBtn')
                  : t('buddy.uploader.saveToCohortBtn', { count: validCount })}
              </span>
            </button>
          </div>
        </form>
      )}
    </article>
  );
}

/**
 * Dual-column CSV uploader container pairing Incoming Erasmus Students (`incoming`)
 * and Local Buddies (`local`) for the currently selected cohort.
 */
export default function DualCsvUploader({
  cohortId,
  incomingParticipants = [],
  localParticipants = [],
  onParticipantsUpdated,
}) {
  const { t } = useLang();

  return (
    <section
      className="buddy-uploader-section"
      aria-label={t('buddy.uploader.sectionLabel')}
    >
      <div className="buddy-uploader-grid">
        {/* Left Card: Incoming Erasmus Students (`role: 'incoming'`) */}
        <RoleUploadCard
          key={`${cohortId}_incoming`}
          cohortId={cohortId}
          role="incoming"
          savedParticipants={incomingParticipants}
          onParticipantsUpdated={onParticipantsUpdated}
        />

        {/* Right Card: Local Buddies (`role: 'local'`) */}
        <RoleUploadCard
          key={`${cohortId}_local`}
          cohortId={cohortId}
          role="local"
          savedParticipants={localParticipants}
          onParticipantsUpdated={onParticipantsUpdated}
        />
      </div>
    </section>
  );
}
