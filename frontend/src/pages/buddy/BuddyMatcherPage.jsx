/**
 * BuddyMatcherPage.jsx — Phase 8.1 Cohort Management Workspace (`/buddy-matcher`)
 * Protected by `manage_buddy_matching` (redirecting unauthorized visitors to `/`).
 * Connects live to Supabase (`buddy_cohorts`, `buddy_participants`, `buddy_matches`):
 * - Renders `<CohortHeader />` for cohort switching, live status updates, creation,
 *   and confirmed cascade deletion.
 * - Renders a Swiss × Bento empty state when 0 cohorts exist (`+ Create First Cohort`).
 * - When a cohort is selected, renders a live 4-Tile KPI Strip (Incoming Students,
 *   Local Buddies, Total Buddy Capacity, Matched Pairs) above the 2-Step Workspace
 *   Placeholder Shell preparing Steps 8.2–8.4.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import {
  AlertCircle,
  FileSpreadsheet,
  Globe,
  HeartHandshake,
  Layers,
  LoaderCircle,
  Plus,
  SlidersHorizontal,
  Upload,
  Users,
} from 'lucide-react';
import { supabase } from '../../lib/supabase.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useLang } from '../../context/LangContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import CohortHeader from '../../components/buddy/CohortHeader.jsx';
import NewCohortModal, {
  DEFAULT_COHORT_WEIGHTS,
} from '../../components/buddy/modals/NewCohortModal.jsx';

export default function BuddyMatcherPage() {
  const { hasPermission, loading: authLoading } = useAuth();
  const { t } = useLang();
  const { showToast } = useToast();

  const canManageBuddies = hasPermission('manage_buddy_matching');

  // Cohort list ordered by `created_at desc` and currently selected cohort ID
  const [cohorts, setCohorts] = useState([]);
  const [selectedCohortId, setSelectedCohortId] = useState(null);
  const [isLoadingCohorts, setIsLoadingCohorts] = useState(
    () => Boolean(supabase)
  );
  const [loadError, setLoadError] = useState(null);

  // Scoped live participant & match statistics for the active cohort
  const [statsState, setStatsState] = useState({
    cohortId: null,
    incoming: 0,
    local: 0,
    capacity: 0,
    matched: 0,
  });

  // Modal & async mutation states
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [isDeletingCohort, setIsDeletingCohort] = useState(false);

  // Keep browser tab title localized on `/buddy-matcher`
  useEffect(() => {
    if (canManageBuddies) {
      document.title = t('buddy.pageTitle');
    }
  }, [canManageBuddies, t]);

  // Fetch all `buddy_cohorts` rows ordered newest-first on mount
  useEffect(() => {
    if (!supabase || authLoading || !canManageBuddies) {
      return undefined;
    }

    let isActive = true;

    async function fetchCohorts() {
      try {
        const { data, error } = await supabase
          .from('buddy_cohorts')
          .select('*')
          .order('created_at', { ascending: false });

        if (!isActive) {
          return;
        }

        if (error) {
          console.error('[ESN Console] Failed to fetch buddy cohorts:', error);
          setLoadError(error.message || t('buddy.loadError'));
          setCohorts([]);
        } else {
          setLoadError(null);
          const rows = Array.isArray(data) ? data : [];
          setCohorts(rows);
          setSelectedCohortId((prev) =>
            prev && rows.some((item) => item.id === prev)
              ? prev
              : (rows[0]?.id ?? null)
          );
        }
      } catch (error) {
        if (!isActive) {
          return;
        }
        console.error('[ESN Console] Unexpected error fetching cohorts:', error);
        setLoadError(t('buddy.loadError'));
        setCohorts([]);
      } finally {
        if (isActive) {
          setIsLoadingCohorts(false);
        }
      }
    }

    fetchCohorts();

    return () => {
      isActive = false;
    };
  }, [authLoading, canManageBuddies, t]);

  // Resolve the effective selected cohort (falling back cleanly to the newest cohort)
  const selectedCohort = useMemo(() => {
    if (cohorts.length === 0) {
      return null;
    }
    if (selectedCohortId) {
      const found = cohorts.find((item) => item.id === selectedCohortId);
      if (found) {
        return found;
      }
    }
    return cohorts[0];
  }, [cohorts, selectedCohortId]);

  const activeCohortId = selectedCohort?.id ?? null;

  // Fetch live `buddy_participants` & `buddy_matches` counts whenever the selected cohort changes
  useEffect(() => {
    if (!supabase || !activeCohortId || !canManageBuddies) {
      return undefined;
    }

    let isActive = true;

    async function fetchCohortStats() {
      try {
        const [participantsRes, matchesRes] = await Promise.all([
          supabase
            .from('buddy_participants')
            .select('id, role, max_capacity')
            .eq('cohort_id', activeCohortId),
          supabase
            .from('buddy_matches')
            .select('id', { count: 'exact', head: true })
            .eq('cohort_id', activeCohortId),
        ]);

        if (!isActive) {
          return;
        }

        const participantRows = Array.isArray(participantsRes.data)
          ? participantsRes.data
          : [];

        let incomingCount = 0;
        let localCount = 0;
        let totalCapacity = 0;

        for (const row of participantRows) {
          if (row.role === 'incoming') {
            incomingCount += 1;
          } else if (row.role === 'local') {
            localCount += 1;
            const cap = Number(row.max_capacity);
            totalCapacity += Number.isFinite(cap) && cap > 0 ? cap : 1;
          }
        }

        const matchedCount = matchesRes.error ? 0 : (matchesRes.count ?? 0);

        setStatsState({
          cohortId: activeCohortId,
          incoming: incomingCount,
          local: localCount,
          capacity: totalCapacity,
          matched: matchedCount,
        });
      } catch (error) {
        if (!isActive) {
          return;
        }
        console.error('[ESN Console] Failed to fetch cohort KPI counts:', error);
        setStatsState({
          cohortId: activeCohortId,
          incoming: 0,
          local: 0,
          capacity: 0,
          matched: 0,
        });
      }
    }

    fetchCohortStats();

    return () => {
      isActive = false;
    };
  }, [activeCohortId, canManageBuddies]);

  // Expose stats matching the currently selected cohort (defaulting cleanly to 0)
  const activeStats =
    statsState.cohortId === activeCohortId
      ? statsState
      : { incoming: 0, local: 0, capacity: 0, matched: 0 };

  // Prepend newly created cohort and select it immediately
  const handleCohortCreated = useCallback((createdCohort) => {
    if (!createdCohort) {
      return;
    }
    setLoadError(null);
    setCohorts((prev) => [
      createdCohort,
      ...prev.filter((item) => item.id !== createdCohort.id),
    ]);
    setSelectedCohortId(createdCohort.id);
    setStatsState({
      cohortId: createdCohort.id,
      incoming: 0,
      local: 0,
      capacity: 0,
      matched: 0,
    });
  }, []);

  // Update `public.buddy_cohorts.status` (`draft` | `active` | `archived`) with optimistic UI
  const handleUpdateCohortStatus = useCallback(
    async (cohort, nextStatus) => {
      if (!supabase || !cohort?.id || isUpdatingStatus) {
        return false;
      }

      const previousStatus = cohort.status;
      setIsUpdatingStatus(true);
      setCohorts((prev) =>
        prev.map((item) =>
          item.id === cohort.id ? { ...item, status: nextStatus } : item
        )
      );

      try {
        const { error } = await supabase
          .from('buddy_cohorts')
          .update({ status: nextStatus })
          .eq('id', cohort.id);

        if (error) {
          console.error('[ESN Console] Failed to update cohort status:', error);
          setCohorts((prev) =>
            prev.map((item) =>
              item.id === cohort.id ? { ...item, status: previousStatus } : item
            )
          );
          showToast(
            error.message || t('buddy.toasts.statusUpdateFailed'),
            'error'
          );
          return false;
        }

        showToast(
          t('buddy.toasts.statusUpdated', {
            title: cohort.title,
            status: t(`buddy.statuses.${nextStatus}`),
          }),
          'success'
        );
        return true;
      } catch (error) {
        console.error('[ESN Console] Unexpected status update error:', error);
        setCohorts((prev) =>
          prev.map((item) =>
            item.id === cohort.id ? { ...item, status: previousStatus } : item
          )
        );
        showToast(t('buddy.toasts.statusUpdateFailed'), 'error');
        return false;
      } finally {
        setIsUpdatingStatus(false);
      }
    },
    [isUpdatingStatus, showToast, t]
  );

  // Delete a cohort from `public.buddy_cohorts` (cascading participants & matches in Postgres)
  const handleDeleteCohort = useCallback(
    async (cohortToDelete) => {
      if (!supabase || !cohortToDelete?.id || isDeletingCohort) {
        return false;
      }

      setIsDeletingCohort(true);
      try {
        const { error } = await supabase
          .from('buddy_cohorts')
          .delete()
          .eq('id', cohortToDelete.id);

        if (error) {
          console.error('[ESN Console] Failed to delete buddy cohort:', error);
          showToast(error.message || t('buddy.toasts.deleteFailed'), 'error');
          return false;
        }

        setCohorts((prev) => {
          const remaining = prev.filter(
            (item) => item.id !== cohortToDelete.id
          );
          setSelectedCohortId(remaining[0]?.id ?? null);
          return remaining;
        });

        showToast(
          t('buddy.toasts.cohortDeleted', { title: cohortToDelete.title }),
          'success'
        );
        return true;
      } catch (error) {
        console.error('[ESN Console] Unexpected error deleting cohort:', error);
        showToast(t('buddy.toasts.deleteFailed'), 'error');
        return false;
      } finally {
        setIsDeletingCohort(false);
      }
    },
    [isDeletingCohort, showToast, t]
  );

  // Redirect unauthorized visitors cleanly back to Suite Home (`/`)
  if (!authLoading && !canManageBuddies) {
    return <Navigate to="/" replace />;
  }

  // Resolve saved compatibility weights for preview on the selected cohort
  const savedWeights =
    selectedCohort?.weights && typeof selectedCohort.weights === 'object'
      ? { ...DEFAULT_COHORT_WEIGHTS, ...selectedCohort.weights }
      : DEFAULT_COHORT_WEIGHTS;

  return (
    <main className="buddy-main">
      {/* Persistent Cohort Management Header */}
      <CohortHeader
        cohorts={cohorts}
        selectedCohort={selectedCohort}
        onSelectCohort={setSelectedCohortId}
        onUpdateStatus={handleUpdateCohortStatus}
        onDeleteCohort={handleDeleteCohort}
        onOpenNewCohort={() => setIsNewModalOpen(true)}
        isUpdatingStatus={isUpdatingStatus}
        isDeletingCohort={isDeletingCohort}
      />

      <div className="buddy-content">
        {/* Optional fetch error banner */}
        {loadError && (
          <div className="bento-card dashboard-banner error" role="alert">
            <AlertCircle size={16} strokeWidth={1.5} aria-hidden="true" />
            <span>
              {t('buddy.loadError')} ({loadError})
            </span>
          </div>
        )}

        {/* Initial loading card, 0-Cohort Empty State, or Active Cohort Workspace */}
        {isLoadingCohorts && cohorts.length === 0 ? (
          <div
            className="bento-card workspace-loading-bar"
            role="status"
            aria-live="polite"
          >
            <LoaderCircle
              size={16}
              strokeWidth={1.5}
              aria-hidden="true"
              className="auth-spinner"
            />
            <span className="font-mono-label">{t('buddy.loadingCohorts')}</span>
          </div>
        ) : !selectedCohort ? (
          /* 0 Cohorts Empty State */
          <section className="bento-card buddy-empty-card" role="status">
            <span className="buddy-empty-icon" aria-hidden="true">
              <Users size={22} strokeWidth={1.5} />
            </span>

            <span className="mono-tag">{t('buddy.empty.kicker')}</span>

            <h2 className="font-editorial buddy-empty-title">
              {t('buddy.empty.title')}
            </h2>

            <p className="buddy-empty-subtitle">{t('buddy.empty.subtitle')}</p>

            <button
              type="button"
              className="btn primary buddy-empty-cta"
              onClick={() => setIsNewModalOpen(true)}
            >
              <Plus size={15} strokeWidth={1.5} aria-hidden="true" />
              <span className="buddy-btn-label">
                {t('buddy.createFirstCohortBtn')}
              </span>
            </button>
          </section>
        ) : (
          <>
            {/* 4-Tile Live KPI Strip */}
            <section
              className="buddy-kpi-strip tabular-nums"
              aria-label={t('buddy.kpi.stripLabel')}
            >
              <article className="bento-card buddy-kpi-tile">
                <div className="buddy-kpi-top">
                  <span className="font-mono-label buddy-kpi-label">
                    {t('buddy.kpi.incoming')}
                  </span>
                  <span className="buddy-kpi-icon" aria-hidden="true">
                    <Globe size={16} strokeWidth={1.5} />
                  </span>
                </div>
                <p className="font-editorial buddy-kpi-value">
                  {activeStats.incoming}
                </p>
                <p className="buddy-kpi-hint">{t('buddy.kpi.incomingHint')}</p>
              </article>

              <article className="bento-card buddy-kpi-tile">
                <div className="buddy-kpi-top">
                  <span className="font-mono-label buddy-kpi-label">
                    {t('buddy.kpi.local')}
                  </span>
                  <span className="buddy-kpi-icon" aria-hidden="true">
                    <Users size={16} strokeWidth={1.5} />
                  </span>
                </div>
                <p className="font-editorial buddy-kpi-value">
                  {activeStats.local}
                </p>
                <p className="buddy-kpi-hint">{t('buddy.kpi.localHint')}</p>
              </article>

              <article className="bento-card buddy-kpi-tile">
                <div className="buddy-kpi-top">
                  <span className="font-mono-label buddy-kpi-label">
                    {t('buddy.kpi.capacity')}
                  </span>
                  <span className="buddy-kpi-icon" aria-hidden="true">
                    <Layers size={16} strokeWidth={1.5} />
                  </span>
                </div>
                <p className="font-editorial buddy-kpi-value">
                  {activeStats.capacity}
                </p>
                <p className="buddy-kpi-hint">{t('buddy.kpi.capacityHint')}</p>
              </article>

              <article
                className={`bento-card buddy-kpi-tile ${
                  activeStats.matched > 0 ? 'is-matched' : ''
                }`}
              >
                <div className="buddy-kpi-top">
                  <span className="font-mono-label buddy-kpi-label">
                    {t('buddy.kpi.matched')}
                  </span>
                  <span className="buddy-kpi-icon" aria-hidden="true">
                    <HeartHandshake size={16} strokeWidth={1.5} />
                  </span>
                </div>
                <p className="font-editorial buddy-kpi-value">
                  {activeStats.matched}
                </p>
                <p className="buddy-kpi-hint">{t('buddy.kpi.matchedHint')}</p>
              </article>
            </section>

            {/* 2-Step Workspace Placeholder Shell (Steps 8.2 & 8.3–8.4) */}
            <section
              className="buddy-steps-grid"
              aria-label={t('buddy.steps.regionLabel')}
            >
              {/* Step 1 Placeholder: Dual-CSV Uploader (Step 8.2) */}
              <article className="bento-card buddy-step-card">
                <header className="buddy-step-header">
                  <span className="buddy-step-icon" aria-hidden="true">
                    <Upload size={18} strokeWidth={1.5} />
                  </span>
                  <span className="mono-tag">{t('buddy.steps.step1Tag')}</span>
                </header>

                <div className="buddy-step-copy">
                  <h2 className="font-editorial buddy-step-title">
                    {t('buddy.steps.step1Title')}
                  </h2>
                  <p className="buddy-step-subtitle">
                    {t('buddy.steps.step1Subtitle')}
                  </p>
                </div>

                <div className="buddy-step-slots">
                  <div className="buddy-slot-row">
                    <span className="buddy-slot-name">
                      <FileSpreadsheet
                        size={14}
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <span>{t('buddy.steps.incomingSlot')}</span>
                    </span>
                    <span className="buddy-slot-badge font-mono-label">
                      {t('buddy.steps.awaitingStep82')}
                    </span>
                  </div>

                  <div className="buddy-slot-row">
                    <span className="buddy-slot-name">
                      <FileSpreadsheet
                        size={14}
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <span>{t('buddy.steps.localSlot')}</span>
                    </span>
                    <span className="buddy-slot-badge font-mono-label">
                      {t('buddy.steps.awaitingStep82')}
                    </span>
                  </div>
                </div>
              </article>

              {/* Step 2 Placeholder: Compatibility Engine & Match Board (Steps 8.3–8.4) */}
              <article className="bento-card buddy-step-card">
                <header className="buddy-step-header">
                  <span className="buddy-step-icon" aria-hidden="true">
                    <SlidersHorizontal size={18} strokeWidth={1.5} />
                  </span>
                  <span className="mono-tag">{t('buddy.steps.step2Tag')}</span>
                </header>

                <div className="buddy-step-copy">
                  <h2 className="font-editorial buddy-step-title">
                    {t('buddy.steps.step2Title')}
                  </h2>
                  <p className="buddy-step-subtitle">
                    {t('buddy.steps.step2Subtitle')}
                  </p>
                </div>

                <div className="buddy-weights-preview">
                  <span className="font-mono-label buddy-weights-heading">
                    {t('buddy.steps.weightsLabel')}
                  </span>

                  <div className="buddy-weight-chips tabular-nums">
                    <span className="buddy-weight-chip font-mono-label">
                      {t('buddy.steps.weightLanguage', {
                        pct: savedWeights.language,
                      })}
                    </span>
                    <span className="buddy-weight-chip font-mono-label">
                      {t('buddy.steps.weightInterests', {
                        pct: savedWeights.interests,
                      })}
                    </span>
                    <span className="buddy-weight-chip font-mono-label">
                      {t('buddy.steps.weightFaculty', {
                        pct: savedWeights.faculty,
                      })}
                    </span>
                    <span className="buddy-weight-chip font-mono-label">
                      {t('buddy.steps.weightPreference', {
                        pct: savedWeights.preference,
                      })}
                    </span>
                  </div>
                </div>
              </article>
            </section>
          </>
        )}
      </div>

      {/* Portaled New Cohort Creation Dialog */}
      <NewCohortModal
        isOpen={isNewModalOpen}
        onClose={() => setIsNewModalOpen(false)}
        onCreated={handleCohortCreated}
      />
    </main>
  );
}
