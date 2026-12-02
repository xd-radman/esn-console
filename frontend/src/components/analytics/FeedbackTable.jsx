/**
 * FeedbackTable.jsx — Interactive Excel-Style Project Data / Responses Table
 * Retains the `FeedbackTable` filename/export so existing imports stay intact,
 * while rendering all project-wide enabled columns (`getActiveColumns`) plus a
 * Session column in a hairline-bordered spreadsheet grid with:
 * - Live bidirectional EN ↔ TR column header and non-numeric cell translation
 *   (`csvTranslations.js`) without mutating stored `responses.extra_data`
 * - "Show Original" toolbar toggle (`Languages` icon) to inspect raw CSV values
 * - Bilingual real-time search matching both raw original and translated values
 * - Column visibility picker popover (`Select All` / `Clear` + per-column checkboxes)
 * - Click-to-sort column headers (numeric sort for `number`, locale-aware `en`/`tr`
 *   alphabetical sort for currently displayed text/category values)
 * - Clean client-side pagination (`25` or `50` rows per page) for large CSVs
 */

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Database,
  Languages,
  Search,
  SearchX,
  X,
} from 'lucide-react';
import { useLang } from '../../context/LangContext.jsx';
import { getActiveColumns } from '../../lib/csvSchema.js';
import { translateCellValue, translateColumnLabel } from '../../lib/csvTranslations.js';

const PAGE_SIZE_OPTIONS = [25, 50];

/**
 * Formats a raw `extra_data` cell value cleanly for display.
 */
function formatCellValue(raw) {
  if (raw === null || raw === undefined) {
    return '';
  }
  return String(raw).trim();
}

/**
 * Checks whether a candidate string matches a search query using both standard
 * Unicode lowercasing and Turkish locale lowercasing (`İ/i`, `I/ı`).
 */
function includesIgnoreCase(candidate, queryStd, queryTr) {
  if (!candidate) {
    return false;
  }
  return (
    candidate.toLowerCase().includes(queryStd) ||
    candidate.toLocaleLowerCase('tr').includes(queryTr)
  );
}

/**
 * Matches a cell value against both its untouched raw CSV string and its EN/TR
 * translated variants so search works seamlessly regardless of active UI language.
 */
function matchesBilingualCell(rawVal, colType, queryStd, queryTr) {
  const rawText = formatCellValue(rawVal);
  if (!rawText) {
    return false;
  }
  if (includesIgnoreCase(rawText, queryStd, queryTr)) {
    return true;
  }
  if (colType === 'number') {
    return false;
  }
  const enText = formatCellValue(translateCellValue(rawText, 'en'));
  if (enText !== rawText && includesIgnoreCase(enText, queryStd, queryTr)) {
    return true;
  }
  const trText = formatCellValue(translateCellValue(rawText, 'tr'));
  return trText !== rawText && includesIgnoreCase(trText, queryStd, queryTr);
}

export default function FeedbackTable({ project, responses = [], formatDateRange }) {
  const { lang, t } = useLang();

  // Interactive toolbar, raw-original toggle, column visibility, sorting & pagination state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchColumn, setSearchColumn] = useState('__all__');
  const [showOriginal, setShowOriginal] = useState(false);
  const [hiddenColumnKeys, setHiddenColumnKeys] = useState(() => new Set());
  const [isColumnMenuOpen, setIsColumnMenuOpen] = useState(false);
  const [sortConfig, setSortConfig] = useState({ key: null, direction: 'asc' });
  const [pageSize, setPageSize] = useState(50);
  const [currentPage, setCurrentPage] = useState(1);

  const searchInputId = useId();
  const searchColId = useId();
  const pageSizeId = useId();
  const captionId = useId();
  const colMenuRef = useRef(null);

  // All project-wide enabled (non-ignored, enabled !== false) columns
  const enabledColumns = useMemo(
    () => getActiveColumns(project?.config?.columns ?? []),
    [project]
  );

  // Visible columns after applying user's column-picker checkboxes
  const visibleColumns = useMemo(
    () => enabledColumns.filter((col) => !hiddenColumnKeys.has(col.key)),
    [enabledColumns, hiddenColumnKeys]
  );

  // Resolves a column header label respecting `showOriginal` and active `lang`
  const getDisplayLabel = useCallback(
    (col) => (showOriginal ? col.label : translateColumnLabel(col, lang)),
    [showOriginal, lang]
  );

  // Resolves a cell's displayed string without mutating underlying `extra_data`
  const getDisplayCellText = useCallback(
    (rawVal, colType) => {
      const rawText = formatCellValue(rawVal);
      if (!rawText || colType === 'number' || showOriginal) {
        return rawText;
      }
      return formatCellValue(translateCellValue(rawText, lang));
    },
    [showOriginal, lang]
  );

  // Keep search-column selector valid if the project schema changes
  const effectiveSearchColumn =
    searchColumn === '__all__' ||
    searchColumn === '__session__' ||
    enabledColumns.some((col) => col.key === searchColumn)
      ? searchColumn
      : '__all__';

  // Close the Columns Picker popover on outside pointer click or Escape key
  useEffect(() => {
    if (!isColumnMenuOpen) {
      return undefined;
    }
    const handlePointerDown = (event) => {
      if (colMenuRef.current && !colMenuRef.current.contains(event.target)) {
        setIsColumnMenuOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsColumnMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isColumnMenuOpen]);

  // 1. Real-time bilingual filtering against selected column or all visible columns + Session
  const filteredRows = useMemo(() => {
    const trimmedQuery = searchQuery.trim();
    const baseRows = [...responses].reverse();

    if (!trimmedQuery) {
      return baseRows;
    }

    const queryStd = trimmedQuery.toLowerCase();
    const queryTr = trimmedQuery.toLocaleLowerCase('tr');
    const selectedColObj = enabledColumns.find(
      (col) => col.key === effectiveSearchColumn
    );

    return baseRows.filter((row) => {
      if (effectiveSearchColumn === '__session__') {
        return includesIgnoreCase(String(row.sessionTitle ?? ''), queryStd, queryTr);
      }

      if (effectiveSearchColumn !== '__all__') {
        return matchesBilingualCell(
          row?.extra_data?.[effectiveSearchColumn],
          selectedColObj?.type,
          queryStd,
          queryTr
        );
      }

      // `__all__`: search across Session + all currently visible columns (fallback to enabled if all hidden)
      const colsToSearch =
        visibleColumns.length > 0 ? visibleColumns : enabledColumns;
      if (includesIgnoreCase(String(row.sessionTitle ?? ''), queryStd, queryTr)) {
        return true;
      }
      return colsToSearch.some((col) =>
        matchesBilingualCell(row?.extra_data?.[col.key], col.type, queryStd, queryTr)
      );
    });
  }, [responses, searchQuery, effectiveSearchColumn, visibleColumns, enabledColumns]);

  // 2. Column sorting (numeric for `number`, locale-aware `localeCompare(..., lang)` on displayed text otherwise)
  const sortedRows = useMemo(() => {
    if (!sortConfig.key) {
      return filteredRows;
    }

    const dirMultiplier = sortConfig.direction === 'asc' ? 1 : -1;
    const matchedCol = enabledColumns.find((col) => col.key === sortConfig.key);
    const isNumeric = matchedCol?.type === 'number';
    const locale = lang === 'tr' ? 'tr' : 'en';

    // Pre-resolve sort keys once per row to avoid repeated translation lookups inside `.sort()`
    const decorated = filteredRows.map((row) => {
      if (sortConfig.key === '__session__') {
        return { row, text: String(row.sessionTitle ?? '').trim(), num: null };
      }
      const rawVal = row?.extra_data?.[sortConfig.key];
      const displayStr = getDisplayCellText(rawVal, matchedCol?.type);
      const parsedNum =
        isNumeric && displayStr !== ''
          ? typeof rawVal === 'number'
            ? rawVal
            : Number(displayStr)
          : null;
      return {
        row,
        text: displayStr,
        num: Number.isFinite(parsedNum) ? parsedNum : null,
      };
    });

    decorated.sort((a, b) => {
      // Push empty cells to the bottom regardless of sort direction
      if (!a.text && !b.text) {
        return 0;
      }
      if (!a.text) {
        return 1;
      }
      if (!b.text) {
        return -1;
      }

      if (isNumeric) {
        if (a.num === null && b.num === null) {
          return 0;
        }
        if (a.num === null) {
          return 1;
        }
        if (b.num === null) {
          return -1;
        }
        return (a.num - b.num) * dirMultiplier;
      }

      return (
        a.text.localeCompare(b.text, locale, {
          numeric: true,
          sensitivity: 'base',
        }) * dirMultiplier
      );
    });

    return decorated.map((item) => item.row);
  }, [filteredRows, sortConfig, enabledColumns, lang, getDisplayCellText]);

  // 3. Pagination slicing (clamped safely to `1..totalPages`)
  const totalFiltered = sortedRows.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const paginatedRows = useMemo(
    () => sortedRows.slice(startIndex, startIndex + pageSize),
    [sortedRows, startIndex, pageSize]
  );

  const showingStart = totalFiltered === 0 ? 0 : startIndex + 1;
  const showingEnd = Math.min(startIndex + pageSize, totalFiltered);
  const hasQuery = searchQuery.trim().length > 0;

  // Toggle ascending / descending sort on any clicked column header
  const handleSortToggle = (columnKey) => {
    setSortConfig((prev) => {
      if (prev.key === columnKey) {
        return {
          key: columnKey,
          direction: prev.direction === 'asc' ? 'desc' : 'asc',
        };
      }
      return { key: columnKey, direction: 'asc' };
    });
    setCurrentPage(1);
  };

  // Toggle a single column in the Columns visibility picker
  const handleToggleColumnVisibility = (columnKey) => {
    setHiddenColumnKeys((prev) => {
      const next = new Set(prev);
      if (next.has(columnKey)) {
        next.delete(columnKey);
      } else {
        next.add(columnKey);
      }
      return next;
    });
  };

  const handleSelectAllColumns = () => {
    setHiddenColumnKeys(new Set());
  };

  const handleClearAllColumns = () => {
    setHiddenColumnKeys(new Set(enabledColumns.map((col) => col.key)));
  };

  const renderSortIcon = (columnKey) => {
    if (sortConfig.key !== columnKey) {
      return (
        <ArrowUpDown
          size={13}
          strokeWidth={1.5}
          aria-hidden="true"
          className="data-sort-icon is-idle"
        />
      );
    }
    return sortConfig.direction === 'asc' ? (
      <ArrowUp
        size={13}
        strokeWidth={1.75}
        aria-hidden="true"
        className="data-sort-icon is-active"
      />
    ) : (
      <ArrowDown
        size={13}
        strokeWidth={1.75}
        aria-hidden="true"
        className="data-sort-icon is-active"
      />
    );
  };

  return (
    <section
      className="bento-card feedback-section data-table-section"
      aria-label={t('dataTable.sectionTitle')}
    >
      {/* Header row: Editorial title, filtered/total row counter, and interactive spreadsheet toolbar */}
      <header className="data-table-header">
        <div className="feedback-heading">
          <h2 className="font-editorial">{t('dataTable.sectionTitle')}</h2>
          <span className="font-mono-label dashboard-section-count tabular-nums">
            {totalFiltered} / {responses.length}
          </span>
        </div>

        {enabledColumns.length > 0 && (
          <div className="data-table-toolbar">
            {/* Search-by-Column target dropdown */}
            <div className="data-col-select-wrap">
              <label htmlFor={searchColId} className="visually-hidden">
                {t('dataTable.searchColumnLabel')}
              </label>
              <select
                id={searchColId}
                className="data-col-select"
                value={effectiveSearchColumn}
                onChange={(event) => {
                  setSearchColumn(event.target.value);
                  setCurrentPage(1);
                }}
              >
                <option value="__all__">{t('dataTable.allColumnsOption')}</option>
                <option value="__session__">{t('feedback.sessionCol')}</option>
                {enabledColumns.map((col) => (
                  <option key={col.key} value={col.key}>
                    {getDisplayLabel(col)}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={14}
                strokeWidth={1.5}
                aria-hidden="true"
                className="data-col-select-chevron"
              />
            </div>

            {/* Real-time search input */}
            <search className="feedback-search-wrap data-search-wrap">
              <label htmlFor={searchInputId} className="visually-hidden">
                {t('dataTable.searchLabel')}
              </label>
              <Search
                size={15}
                strokeWidth={1.5}
                aria-hidden="true"
                className="feedback-search-icon"
              />
              <input
                id={searchInputId}
                type="search"
                name="data-table-search"
                className="feedback-search-input"
                placeholder={t('dataTable.searchPlaceholder')}
                value={searchQuery}
                onChange={(event) => {
                  setSearchQuery(event.target.value);
                  setCurrentPage(1);
                }}
              />
              {hasQuery && (
                <button
                  type="button"
                  className="btn ghost feedback-search-clear"
                  aria-label={t('feedback.clearSearch')}
                  onClick={() => {
                    setSearchQuery('');
                    setCurrentPage(1);
                  }}
                >
                  <X size={14} strokeWidth={1.5} aria-hidden="true" />
                </button>
              )}
            </search>

            {/* Show Original toggle button (`aria-pressed`) to inspect untouched raw CSV values */}
            <button
              type="button"
              className="btn data-original-toggle-btn"
              aria-pressed={showOriginal}
              onClick={() => setShowOriginal((prev) => !prev)}
            >
              <Languages size={14} strokeWidth={1.5} aria-hidden="true" />
              <span>{t('dataTable.showOriginalBtn')}</span>
            </button>

            {/* Columns visibility picker popover */}
            <div className="data-col-picker" ref={colMenuRef}>
              <button
                type="button"
                className="btn data-col-picker-btn"
                aria-expanded={isColumnMenuOpen}
                aria-haspopup="menu"
                onClick={() => setIsColumnMenuOpen((prev) => !prev)}
              >
                <Columns3 size={14} strokeWidth={1.5} aria-hidden="true" />
                <span>{t('dataTable.columnsBtn')}</span>
                <span className="font-mono-label data-col-picker-count tabular-nums">
                  {visibleColumns.length}/{enabledColumns.length}
                </span>
              </button>

              {isColumnMenuOpen && (
                <div
                  className="bento-card elevated data-col-popover"
                  role="menu"
                  aria-label={t('dataTable.columnsPickerTitle')}
                >
                  <div className="data-col-popover-head hairline-bottom">
                    <span className="font-mono-label data-col-popover-title">
                      {t('dataTable.columnsPickerTitle')}
                    </span>
                    <div className="data-col-popover-actions">
                      <button
                        type="button"
                        className="btn ghost data-col-action-link"
                        onClick={handleSelectAllColumns}
                      >
                        {t('dataTable.selectAll')}
                      </button>
                      <button
                        type="button"
                        className="btn ghost data-col-action-link"
                        onClick={handleClearAllColumns}
                      >
                        {t('dataTable.clearAll')}
                      </button>
                    </div>
                  </div>

                  <div className="data-col-popover-list">
                    {enabledColumns.map((col) => {
                      const isChecked = !hiddenColumnKeys.has(col.key);
                      return (
                        <label key={col.key} className="data-col-option">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleColumnVisibility(col.key)}
                          />
                          <span className="data-col-option-label">
                            {getDisplayLabel(col)}
                          </span>
                          <span className="font-mono-label data-col-option-type">
                            {t(`modal.colTypes.${col.type}`)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Empty states: no enabled columns, or zero rows matching current filter */}
      {enabledColumns.length === 0 ? (
        <div className="feedback-empty-state">
          <Database size={22} strokeWidth={1.5} aria-hidden="true" />
          <p>{t('dataTable.noEnabledColumns')}</p>
        </div>
      ) : totalFiltered === 0 ? (
        <div className="feedback-empty-state">
          {hasQuery ? (
            <SearchX size={22} strokeWidth={1.5} aria-hidden="true" />
          ) : (
            <Database size={22} strokeWidth={1.5} aria-hidden="true" />
          )}
          <p>{hasQuery ? t('dataTable.emptySearch') : t('dataTable.emptyAll')}</p>
        </div>
      ) : (
        <>
          {/* Spreadsheet scroll container with sticky header and hairline cell grid */}
          <div
            tabIndex={0}
            role="region"
            aria-labelledby={captionId}
            className="data-table-scroll"
          >
            <table className="spreadsheet-table">
              <caption id={captionId} className="visually-hidden">
                {t('dataTable.tableCaption')}
              </caption>
              <thead>
                <tr>
                  <th
                    scope="col"
                    aria-sort={
                      sortConfig.key === '__session__'
                        ? sortConfig.direction === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : undefined
                    }
                  >
                    <button
                      type="button"
                      className="data-sort-btn"
                      onClick={() => handleSortToggle('__session__')}
                    >
                      <span>{t('feedback.sessionCol')}</span>
                      {renderSortIcon('__session__')}
                    </button>
                  </th>

                  {visibleColumns.map((col) => (
                    <th
                      key={col.key}
                      scope="col"
                      aria-sort={
                        sortConfig.key === col.key
                          ? sortConfig.direction === 'asc'
                            ? 'ascending'
                            : 'descending'
                          : undefined
                      }
                    >
                      <button
                        type="button"
                        className="data-sort-btn"
                        onClick={() => handleSortToggle(col.key)}
                      >
                        <span>{getDisplayLabel(col)}</span>
                        {renderSortIcon(col.key)}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {paginatedRows.map((row) => {
                  const dateTooltip = formatDateRange
                    ? formatDateRange(row.startDate, row.endDate, lang)
                    : row.startDate;

                  return (
                    <tr key={row.id}>
                      <th scope="row" className="spreadsheet-session-cell">
                        <span
                          className="mono-tag feedback-session-tag"
                          title={dateTooltip || undefined}
                        >
                          {row.sessionTitle}
                        </span>
                      </th>

                      {visibleColumns.map((col) => {
                        const text = getDisplayCellText(
                          row?.extra_data?.[col.key],
                          col.type
                        );
                        const cellClass =
                          col.type === 'number'
                            ? 'spreadsheet-cell cell-numeric tabular-nums'
                            : col.type === 'text'
                              ? 'spreadsheet-cell cell-text'
                              : 'spreadsheet-cell cell-category';

                        return (
                          <td key={col.key} className={cellClass}>
                            {text || '—'}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination footer: range summary, rows-per-page selector, and Prev/Next controls */}
          <footer className="data-table-footer hairline-top">
            <span className="font-mono-label data-pagination-summary tabular-nums">
              {t('dataTable.showingRange', {
                start: showingStart,
                end: showingEnd,
                total: totalFiltered,
              })}
            </span>

            <div className="data-pagination-controls">
              <div className="data-pagesize-group">
                <label htmlFor={pageSizeId} className="font-mono-label data-pagesize-label">
                  {t('dataTable.rowsPerPage')}
                </label>
                <div className="data-pagesize-wrap">
                  <select
                    id={pageSizeId}
                    className="data-pagesize-select tabular-nums"
                    value={String(pageSize)}
                    onChange={(event) => {
                      setPageSize(Number(event.target.value));
                      setCurrentPage(1);
                    }}
                  >
                    {PAGE_SIZE_OPTIONS.map((size) => (
                      <option key={size} value={String(size)}>
                        {size}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    size={13}
                    strokeWidth={1.5}
                    aria-hidden="true"
                    className="data-col-select-chevron"
                  />
                </div>
              </div>

              <div className="data-page-nav">
                <button
                  type="button"
                  className="btn ghost data-page-btn"
                  disabled={safePage <= 1}
                  aria-label={t('dataTable.prevPage')}
                  onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                >
                  <ChevronLeft size={15} strokeWidth={1.5} aria-hidden="true" />
                  <span>{t('dataTable.prev')}</span>
                </button>

                <span className="font-mono-label data-page-indicator tabular-nums">
                  {safePage} / {totalPages}
                </span>

                <button
                  type="button"
                  className="btn ghost data-page-btn"
                  disabled={safePage >= totalPages}
                  aria-label={t('dataTable.nextPage')}
                  onClick={() =>
                    setCurrentPage((prev) => Math.min(totalPages, prev + 1))
                  }
                >
                  <span>{t('dataTable.next')}</span>
                  <ChevronRight size={15} strokeWidth={1.5} aria-hidden="true" />
                </button>
              </div>
            </div>
          </footer>
        </>
      )}
    </section>
  );
}
