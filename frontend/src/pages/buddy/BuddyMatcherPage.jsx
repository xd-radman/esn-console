/**
 * BuddyMatcherPage.jsx — Phase 8 Buddy Matching System Workspace (`/buddy-matcher`)
 * Protected by `manage_buddy_matching` (redirecting unauthorized visitors to `/`).
 * Connects live to Supabase (`buddy_cohorts`, `buddy_participants`, `buddy_matches`):
 * - Renders `<CohortHeader />` for cohort switching, live status updates, creation,
 *   and confirmed cascade deletion.
 * - Renders a Swiss × Bento empty state when 0 cohorts exist (`+ Create First Cohort`).
 * - When a cohort is selected, renders:
 *   1. Live 4-Tile KPI Strip (Incoming Students, Local Buddies, Total Buddy Capacity, Matched Pairs).
 *   2. `<DualCsvUploader />` for Incoming & Local CSV ingestion and flexible column mapping.
 *   3. Collapsible "Imported Roster Preview" Swiss table (`Incoming | Local` filter pill)
 *      highlighting missing contacts and displaying faculty, languages, interests, and capacity.
 *   4. `<MatchingRulesBar />` (weight sliders + Run Auto-Matching persisting `buddy_matches`).
 *   5. Interactive `<MatchBoard />` + `<UnmatchedDrawer />` paired with `<SwapBuddyModal />`
 *      for lock/unlock, manual swap/assign, CSV export, and WhatsApp intro generation.
 */

import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Globe,
  HeartHandshake,
  Layers,
  LoaderCircle,
  Plus,
  Table2,
  Upload,
  Users,
} from 'lucide-react';
import { supabase } from '../../lib/supabase.js';
import {
  DEFAULT_MATCH_WEIGHTS,
  MATCH_WEIGHT_KEYS,
  runBuddyMatching,
  sanitizeMatchWeights,
} from '../../lib/buddyMatcher.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useLang } from '../../context/LangContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import CohortHeader from '../../components/buddy/CohortHeader.jsx';
import DualCsvUploader from '../../components/buddy/DualCsvUploader.jsx';
import MatchingRulesBar from '../../components/buddy/MatchingRulesBar.jsx';
import MatchBoard from '../../components/buddy/MatchBoard.jsx';
import UnmatchedDrawer from '../../components/buddy/UnmatchedDrawer.jsx';
import NewCohortModal from '../../components/buddy/modals/NewCohortModal.jsx';
import SwapBuddyModal from '../../components/buddy/modals/SwapBuddyModal.jsx';

export default function BuddyMatcherPage() {
  const { hasPermission, loading: authLoading } = useAuth();
  const { t } = useLang();
  const { showToast } = useToast();

  // Granular Buddy Matching System permissions
  const canViewBuddySystem = hasPermission('view_buddy_system');
  const canManageCohorts = hasPermission('manage_buddy_cohorts');
  const canManageRosters = hasPermission('manage_buddy_rosters');
  const canManageMatches = hasPermission('manage_buddy_matches');

  // Unique IDs for collapsible panels & scrollable table region accessibility
  const uploaderPanelId = useId();
  const rosterPanelId = useId();
  const rosterCaptionId = useId();
  const filterIncomingId = useId();
  const filterLocalId = useId();

  // Cohort list ordered by `created_at desc` and currently selected cohort ID
  const [cohorts, setCohorts] = useState([]);
  const [selectedCohortId, setSelectedCohortId] = useState(null);
  const [isLoadingCohorts, setIsLoadingCohorts] = useState(
    () => Boolean(supabase)
  );
  const [loadError, setLoadError] = useState(null);

  // Scoped live `buddy_participants` & `buddy_matches` rows for the active cohort
  const [cohortData, setCohortData] = useState({
    cohortId: null,
    participants: [],
    matches: [],
  });

  // Cohort-scoped unsaved slider weights (null = use saved cohort weights)
  const [weightsDraft, setWeightsDraft] = useState({ cohortId: null, weights: null });
  const [isSavingWeights, setIsSavingWeights] = useState(false);
  const [isRunningMatch, setIsRunningMatch] = useState(false);

  // Collapsible Dual-CSV Uploader (`null` = auto-collapsed once both rosters exist)
  const [uploaderExpandedCohortId, setUploaderExpandedCohortId] = useState(null);

  // Collapsible Imported Roster Preview panel & role filter pill (`incoming` | `local`)
  const [isRosterOpen, setIsRosterOpen] = useState(true);
  const [rosterRoleFilter, setRosterRoleFilter] = useState(null);

  // Modal & async mutation states
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [isDeletingCohort, setIsDeletingCohort] = useState(false);
  const [busyMatchId, setBusyMatchId] = useState(null);
  const [isLockingAll, setIsLockingAll] = useState(false);
  const [isSavingSwap, setIsSavingSwap] = useState(false);
  const [swapTarget, setSwapTarget] = useState(null);

  // Keep browser tab title localized on `/buddy-matcher`
  useEffect(() => {
    if (canViewBuddySystem) {
      document.title = t('buddy.pageTitle');
    }
  }, [canViewBuddySystem, t]);

  // Fetch all `buddy_cohorts` rows ordered newest-first on mount
  useEffect(() => {
    if (!supabase || authLoading || !canViewBuddySystem) {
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
  }, [authLoading, canViewBuddySystem, t]);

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

  // Reusable query returning full `buddy_participants` & `buddy_matches` rows
  const fetchCohortSnapshot = useCallback(async (targetCohortId) => {
    const [participantsRes, matchesRes] = await Promise.all([
      supabase
        .from('buddy_participants')
        .select('*')
        .eq('cohort_id', targetCohortId)
        .order('created_at', { ascending: true }),
      supabase.from('buddy_matches').select('*').eq('cohort_id', targetCohortId),
    ]);

    return {
      participants: Array.isArray(participantsRes.data)
        ? participantsRes.data
        : [],
      matches:
        !matchesRes.error && Array.isArray(matchesRes.data) ? matchesRes.data : [],
    };
  }, []);

  // Fetch participants & match counts whenever the selected cohort changes
  useEffect(() => {
    if (!supabase || !activeCohortId || !canViewBuddySystem) {
      return undefined;
    }

    let isActive = true;

    async function syncActiveCohort() {
      try {
        const snapshot = await fetchCohortSnapshot(activeCohortId);
        if (isActive) {
          setCohortData({ cohortId: activeCohortId, ...snapshot });
        }
      } catch (error) {
        if (isActive) {
          console.error(
            '[ESN Console] Failed to fetch cohort participants & matches:',
            error
          );
          setCohortData({
            cohortId: activeCohortId,
            participants: [],
            matches: [],
          });
        }
      }
    }

    syncActiveCohort();

    return () => {
      isActive = false;
    };
  }, [activeCohortId, canViewBuddySystem, fetchCohortSnapshot]);

  // Callback passed to `<DualCsvUploader />` so KPIs & Roster Preview refresh instantaneously
  const handleParticipantsUpdated = useCallback(async () => {
    if (!supabase || !activeCohortId || !canViewBuddySystem) {
      return;
    }

    try {
      const snapshot = await fetchCohortSnapshot(activeCohortId);
      setCohortData({ cohortId: activeCohortId, ...snapshot });

      // Auto-collapse the 2-column uploader once both Incoming and Local rosters are populated
      const hasIncoming = snapshot.participants.some((row) => row.role === 'incoming');
      const hasLocal = snapshot.participants.some((row) => row.role === 'local');
      if (hasIncoming && hasLocal) {
        setUploaderExpandedCohortId(null);
      }
    } catch (error) {
      console.error(
        '[ESN Console] Failed to refresh cohort participants & matches:',
        error
      );
    }
  }, [activeCohortId, canViewBuddySystem, fetchCohortSnapshot]);

  // Partition active cohort participants by role (`incoming` vs `local`)
  const activeParticipants = useMemo(
    () =>
      cohortData.cohortId === activeCohortId ? cohortData.participants : [],
    [activeCohortId, cohortData]
  );

  const incomingParticipants = useMemo(
    () => activeParticipants.filter((row) => row.role === 'incoming'),
    [activeParticipants]
  );

  const localParticipants = useMemo(
    () => activeParticipants.filter((row) => row.role === 'local'),
    [activeParticipants]
  );

  // Saved `buddy_matches` rows for the active cohort
  const activeMatches = useMemo(
    () => (cohortData.cohortId === activeCohortId ? cohortData.matches : []),
    [activeCohortId, cohortData]
  );

  // Participant lookup by ID for match name resolution
  const participantsById = useMemo(
    () => new Map(activeParticipants.map((row) => [row.id, row])),
    [activeParticipants]
  );

  // Incoming students not present in any saved match
  const unmatchedIncoming = useMemo(() => {
    const matchedIds = new Set(activeMatches.map((m) => m.incoming_student_id));
    return incomingParticipants.filter((row) => !matchedIds.has(row.id));
  }, [activeMatches, incomingParticipants]);

  // Local buddies who still have open capacity (`assigned < max_capacity`)
  const availableLocals = useMemo(() => {
    const loadByLocal = new Map();
    for (const match of activeMatches) {
      loadByLocal.set(
        match.local_buddy_id,
        (loadByLocal.get(match.local_buddy_id) ?? 0) + 1
      );
    }

    return localParticipants
      .map((buddy) => {
        const cap = Number(buddy.max_capacity);
        const maxCap = Number.isFinite(cap) && cap > 0 ? cap : 1;
        const used = loadByLocal.get(buddy.id) ?? 0;
        return { ...buddy, remainingCapacity: Math.max(0, maxCap - used) };
      })
      .filter((buddy) => buddy.remainingCapacity > 0);
  }, [activeMatches, localParticipants]);

  const lockedMatchCount = useMemo(
    () => activeMatches.filter((m) => m.status === 'locked').length,
    [activeMatches]
  );

  // Compute live 4-Tile KPI summary values directly from fetched rows
  const activeStats = useMemo(() => {
    const capacity = localParticipants.reduce((sum, row) => {
      const cap = Number(row.max_capacity);
      return sum + (Number.isFinite(cap) && cap > 0 ? cap : 1);
    }, 0);

    const scoreTotal = activeMatches.reduce(
      (sum, m) => sum + (Number(m.compatibility_score) || 0),
      0
    );

    return {
      incoming: incomingParticipants.length,
      local: localParticipants.length,
      capacity,
      matched: activeMatches.length,
      locked: lockedMatchCount,
      unmatched: unmatchedIncoming.length,
      avgScore:
        activeMatches.length > 0
          ? Number((scoreTotal / activeMatches.length).toFixed(1))
          : 0,
    };
  }, [
    activeMatches,
    incomingParticipants.length,
    localParticipants,
    lockedMatchCount,
    unmatchedIncoming.length,
  ]);

  // Saved cohort weights (sanitized, merged over defaults)
  const savedWeights = useMemo(
    () =>
      sanitizeMatchWeights({
        ...DEFAULT_MATCH_WEIGHTS,
        ...(selectedCohort?.weights && typeof selectedCohort.weights === 'object'
          ? selectedCohort.weights
          : {}),
      }),
    [selectedCohort]
  );

  // Effective slider weights: unsaved draft for this cohort, else saved weights
  const draftWeights =
    weightsDraft.cohortId === activeCohortId && weightsDraft.weights
      ? weightsDraft.weights
      : savedWeights;

  const hasUnsavedWeights = MATCH_WEIGHT_KEYS.some(
    (key) => draftWeights[key] !== savedWeights[key]
  );

  // Update one slider value in the cohort-scoped draft
  const handleWeightChange = useCallback(
    (key, value) => {
      setWeightsDraft((prev) => ({
        cohortId: activeCohortId,
        weights: {
          ...(prev.cohortId === activeCohortId && prev.weights
            ? prev.weights
            : savedWeights),
          [key]: value,
        },
      }));
    },
    [activeCohortId, savedWeights]
  );

  // Restore `DEFAULT_MATCH_WEIGHTS` in the draft (persisted on Save / Run)
  const handleResetWeights = useCallback(() => {
    setWeightsDraft({ cohortId: activeCohortId, weights: { ...DEFAULT_MATCH_WEIGHTS } });
  }, [activeCohortId]);

  // Persist weights to `public.buddy_cohorts.weights` and mirror them locally
  const persistCohortWeights = useCallback(async (cohortId, weightsToSave) => {
    const { error } = await supabase
      .from('buddy_cohorts')
      .update({ weights: weightsToSave })
      .eq('id', cohortId);

    if (error) {
      throw error;
    }

    setCohorts((prev) =>
      prev.map((item) =>
        item.id === cohortId ? { ...item, weights: weightsToSave } : item
      )
    );
    setWeightsDraft({ cohortId: null, weights: null });
  }, []);

  // Quick Save Weights action
  const handleSaveWeights = useCallback(async () => {
    if (!supabase || !selectedCohort || isSavingWeights) {
      return;
    }

    setIsSavingWeights(true);
    try {
      await persistCohortWeights(selectedCohort.id, sanitizeMatchWeights(draftWeights));
      showToast(t('buddy.toasts.weightsSaved', { title: selectedCohort.title }), 'success');
    } catch (error) {
      console.error('[ESN Console] Failed to save cohort weights:', error);
      showToast(error?.message || t('buddy.toasts.weightsSaveFailed'), 'error');
    } finally {
      setIsSavingWeights(false);
    }
  }, [draftWeights, isSavingWeights, persistCohortWeights, selectedCohort, showToast, t]);

  /**
   * Run Auto-Matching:
   * 1. Save weights  2. Run engine client-side (respecting fresh locked rows)
   * 3. Replace only `proposed` rows  4. Refresh matches, KPIs & toast summary.
   */
  const handleRunMatching = useCallback(async () => {
    if (
      !supabase ||
      !selectedCohort ||
      isRunningMatch ||
      incomingParticipants.length === 0 ||
      localParticipants.length === 0
    ) {
      return;
    }

    const cohortId = selectedCohort.id;
    const weightsToApply = sanitizeMatchWeights(draftWeights);
    setIsRunningMatch(true);

    try {
      await persistCohortWeights(cohortId, weightsToApply);

      // Re-read current matches so locks made elsewhere are never overwritten
      const { data: currentMatches, error: matchesError } = await supabase
        .from('buddy_matches')
        .select('*')
        .eq('cohort_id', cohortId);
      if (matchesError) {
        throw matchesError;
      }

      const result = runBuddyMatching({
        incomingStudents: incomingParticipants,
        localBuddies: localParticipants,
        existingMatches: currentMatches || [],
        weights: weightsToApply,
      });

      // Delete only `proposed` rows (locked rows are never touched)
      const { error: deleteError } = await supabase
        .from('buddy_matches')
        .delete()
        .eq('cohort_id', cohortId)
        .eq('status', 'proposed');
      if (deleteError) {
        throw deleteError;
      }

      if (result.proposedMatches.length > 0) {
        const { error: insertError } = await supabase.from('buddy_matches').insert(
          result.proposedMatches.map((match) => ({ ...match, cohort_id: cohortId }))
        );
        if (insertError) {
          throw insertError;
        }
      }

      const snapshot = await fetchCohortSnapshot(cohortId);
      setCohortData({ cohortId, ...snapshot });

      showToast(
        t('buddy.toasts.matchingComplete', {
          proposed: result.stats.proposedCount,
          locked: result.stats.lockedCount,
          avg: result.stats.avgScore,
          unmatched: result.stats.unmatchedCount,
        }),
        'success'
      );
    } catch (error) {
      console.error('[ESN Console] Auto-matching failed:', error);
      showToast(error?.message || t('buddy.toasts.matchingFailed'), 'error');
    } finally {
      setIsRunningMatch(false);
    }
  }, [
    draftWeights,
    fetchCohortSnapshot,
    incomingParticipants,
    isRunningMatch,
    localParticipants,
    persistCohortWeights,
    selectedCohort,
    showToast,
    t,
  ]);

  // Toggle a single match between `'locked'` and `'proposed'` in `public.buddy_matches`
  const handleToggleLockMatch = useCallback(
    async (match) => {
      if (!supabase || !match?.id || busyMatchId) {
        return;
      }

      const nextStatus = match.status === 'locked' ? 'proposed' : 'locked';
      const incomingName =
        participantsById.get(match.incoming_student_id)?.full_name ||
        t('buddy.results.unknownParticipant');
      const localName =
        participantsById.get(match.local_buddy_id)?.full_name ||
        t('buddy.results.unknownParticipant');

      setBusyMatchId(match.id);
      try {
        const { data, error } = await supabase
          .from('buddy_matches')
          .update({ status: nextStatus })
          .eq('id', match.id)
          .select('*')
          .single();

        if (error) {
          throw error;
        }

        setCohortData((prev) => ({
          ...prev,
          matches: prev.matches.map((item) =>
            item.id === match.id ? (data ?? { ...item, status: nextStatus }) : item
          ),
        }));

        showToast(
          t(
            nextStatus === 'locked'
              ? 'buddy.toasts.pairLocked'
              : 'buddy.toasts.pairUnlocked',
            { incoming: incomingName, local: localName }
          ),
          'success'
        );
      } catch (error) {
        console.error('[ESN Console] Failed to toggle match lock:', error);
        showToast(error?.message || t('buddy.toasts.lockFailed'), 'error');
      } finally {
        setBusyMatchId(null);
      }
    },
    [busyMatchId, participantsById, showToast, t]
  );

  // Bulk-lock all `'proposed'` matches in the active cohort
  const handleLockAllProposed = useCallback(async () => {
    if (!supabase || !activeCohortId || isLockingAll) {
      return;
    }

    const proposedCount = activeMatches.filter((m) => m.status !== 'locked').length;
    if (proposedCount === 0) {
      showToast(t('buddy.toasts.nothingToLock'), 'info');
      return;
    }

    setIsLockingAll(true);
    try {
      const { error } = await supabase
        .from('buddy_matches')
        .update({ status: 'locked' })
        .eq('cohort_id', activeCohortId)
        .eq('status', 'proposed');

      if (error) {
        throw error;
      }

      setCohortData((prev) => ({
        ...prev,
        matches: prev.matches.map((item) =>
          item.status === 'proposed' ? { ...item, status: 'locked' } : item
        ),
      }));

      showToast(t('buddy.toasts.lockedAll', { count: proposedCount }), 'success');
    } catch (error) {
      console.error('[ESN Console] Failed to lock all proposed pairs:', error);
      showToast(error?.message || t('buddy.toasts.lockAllFailed'), 'error');
    } finally {
      setIsLockingAll(false);
    }
  }, [activeCohortId, activeMatches, isLockingAll, showToast, t]);

  // Delete a match row, moving the incoming student back to the Unmatched Queue
  const handleUnmatchPair = useCallback(
    async (match) => {
      if (!supabase || !match?.id || busyMatchId) {
        return;
      }

      const incomingName =
        participantsById.get(match.incoming_student_id)?.full_name ||
        t('buddy.results.unknownParticipant');
      const localName =
        participantsById.get(match.local_buddy_id)?.full_name ||
        t('buddy.results.unknownParticipant');

      setBusyMatchId(match.id);
      try {
        const { error } = await supabase
          .from('buddy_matches')
          .delete()
          .eq('id', match.id);

        if (error) {
          throw error;
        }

        setCohortData((prev) => ({
          ...prev,
          matches: prev.matches.filter((item) => item.id !== match.id),
        }));

        showToast(
          t('buddy.toasts.pairUnmatched', {
            incoming: incomingName,
            local: localName,
          }),
          'success'
        );
      } catch (error) {
        console.error('[ESN Console] Failed to unmatch buddy pair:', error);
        showToast(error?.message || t('buddy.toasts.unmatchFailed'), 'error');
      } finally {
        setBusyMatchId(null);
      }
    },
    [busyMatchId, participantsById, showToast, t]
  );

  // Upsert a manually assigned or swapped pair as `'locked'` in `public.buddy_matches`
  const handleAssignOrSwapBuddy = useCallback(
    async (incomingStudentId, newLocalBuddyId, scoreResult) => {
      if (!supabase || !activeCohortId || isSavingSwap) {
        return false;
      }

      const wasExisting = activeMatches.some(
        (m) => m.incoming_student_id === incomingStudentId
      );
      const incomingName =
        participantsById.get(incomingStudentId)?.full_name ||
        t('buddy.results.unknownParticipant');
      const localName =
        participantsById.get(newLocalBuddyId)?.full_name ||
        t('buddy.results.unknownParticipant');

      setIsSavingSwap(true);
      try {
        const payload = {
          cohort_id: activeCohortId,
          incoming_student_id: incomingStudentId,
          local_buddy_id: newLocalBuddyId,
          compatibility_score: Number(scoreResult?.score) || 0,
          match_reasons: Array.isArray(scoreResult?.reasons)
            ? scoreResult.reasons
            : [],
          status: 'locked',
        };

        const { data, error } = await supabase
          .from('buddy_matches')
          .upsert(payload, { onConflict: 'cohort_id,incoming_student_id' })
          .select('*')
          .single();

        if (error) {
          throw error;
        }

        const savedRow = data ?? payload;
        setCohortData((prev) => {
          const exists = prev.matches.some(
            (m) => m.incoming_student_id === incomingStudentId
          );
          return {
            ...prev,
            matches: exists
              ? prev.matches.map((m) =>
                  m.incoming_student_id === incomingStudentId ? savedRow : m
                )
              : [...prev.matches, savedRow],
          };
        });

        showToast(
          t(
            wasExisting
              ? 'buddy.toasts.buddySwapped'
              : 'buddy.toasts.buddyAssigned',
            { incoming: incomingName, local: localName }
          ),
          'success'
        );
        return true;
      } catch (error) {
        console.error('[ESN Console] Failed to assign/swap buddy:', error);
        showToast(error?.message || t('buddy.toasts.assignFailed'), 'error');
        return false;
      } finally {
        setIsSavingSwap(false);
      }
    },
    [activeCohortId, activeMatches, isSavingSwap, participantsById, showToast, t]
  );

  // Open SwapBuddyModal for either an existing pair (Swap) or an unmatched student (Assign)
  const handleOpenSwapModal = useCallback((incomingStudent, currentLocalBuddy = null) => {
    if (!incomingStudent) {
      return;
    }
    setSwapTarget({ incomingStudent, currentLocalBuddy });
  }, []);

  // Auto-collapse uploader when both rosters exist unless coordinator explicitly expanded it
  const bothRostersReady =
    incomingParticipants.length > 0 && localParticipants.length > 0;
  const isUploaderExpanded =
    !bothRostersReady || uploaderExpandedCohortId === activeCohortId;

  // Smart default filter: show `local` automatically if only local buddies are uploaded so far
  const effectiveRosterRole =
    rosterRoleFilter ??
    (incomingParticipants.length === 0 && localParticipants.length > 0
      ? 'local'
      : 'incoming');

  const visibleRosterRows =
    effectiveRosterRole === 'local' ? localParticipants : incomingParticipants;

  // Reset manual role filter & uploader expansion override when switching cohorts
  const handleSelectCohort = useCallback((nextCohortId) => {
    setSelectedCohortId(nextCohortId);
    setRosterRoleFilter(null);
    setUploaderExpandedCohortId(null);
  }, []);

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
    setRosterRoleFilter(null);
    setUploaderExpandedCohortId(null);
    setCohortData({
      cohortId: createdCohort.id,
      participants: [],
      matches: [],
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
        setRosterRoleFilter(null);
        setUploaderExpandedCohortId(null);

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
  if (!authLoading && !canViewBuddySystem) {
    return <Navigate to="/" replace />;
  }

  return (
    <main className="buddy-main">
      {/* Persistent Cohort Management Header */}
      <CohortHeader
        cohorts={cohorts}
        selectedCohort={selectedCohort}
        onSelectCohort={handleSelectCohort}
        onUpdateStatus={handleUpdateCohortStatus}
        onDeleteCohort={handleDeleteCohort}
        onOpenNewCohort={() => canManageCohorts && setIsNewModalOpen(true)}
        isUpdatingStatus={isUpdatingStatus}
        isDeletingCohort={isDeletingCohort}
        canManageCohorts={canManageCohorts}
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

            {canManageCohorts && (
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
            )}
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
                <p className="buddy-kpi-hint">
                  {activeStats.matched > 0
                    ? t('buddy.kpi.matchedDetailHint', {
                        avg: activeStats.avgScore,
                        locked: activeStats.locked,
                        unmatched: activeStats.unmatched,
                      })
                    : t('buddy.kpi.matchedHint')}
                </p>
              </article>
            </section>

            {/* Step 1: Auto-Collapsing "Rosters Ready" Status Bar & Dual-CSV Uploader (`manage_buddy_rosters`) */}
            {bothRostersReady && (
              <section
                className="bento-card buddy-rosters-ready-bar"
                aria-label={t('buddy.uploader.rostersReadyPill')}
              >
                <div className="buddy-rosters-ready-info">
                  <span className="buddy-rosters-ready-icon" aria-hidden="true">
                    <CheckCircle2 size={17} strokeWidth={1.5} />
                  </span>
                  <span className="font-mono-label buddy-rosters-ready-pill">
                    {t('buddy.uploader.rostersReadyPill')}
                  </span>
                  <span className="buddy-rosters-ready-summary tabular-nums">
                    {t('buddy.uploader.rostersReadySummary', {
                      incoming: activeStats.incoming,
                      local: activeStats.local,
                      capacity: activeStats.capacity,
                    })}
                  </span>
                </div>

                {canManageRosters && (
                  <button
                    type="button"
                    className="btn buddy-compact-btn buddy-rosters-ready-toggle"
                    aria-expanded={isUploaderExpanded}
                    aria-controls={uploaderPanelId}
                    onClick={() =>
                      setUploaderExpandedCohortId(
                        isUploaderExpanded ? null : activeCohortId
                      )
                    }
                  >
                    {isUploaderExpanded ? (
                      <ChevronUp size={15} strokeWidth={1.5} aria-hidden="true" />
                    ) : (
                      <Upload size={14} strokeWidth={1.5} aria-hidden="true" />
                    )}
                    <span>
                      {isUploaderExpanded
                        ? t('buddy.uploader.hideUploaderBtn')
                        : t('buddy.uploader.manageCsvsBtn')}
                    </span>
                  </button>
                )}
              </section>
            )}

            {canManageRosters && isUploaderExpanded && (
              <div id={uploaderPanelId}>
                <DualCsvUploader
                  cohortId={activeCohortId}
                  incomingParticipants={incomingParticipants}
                  localParticipants={localParticipants}
                  onParticipantsUpdated={handleParticipantsUpdated}
                />
              </div>
            )}

            {/* Collapsible "Imported Roster Preview" Swiss Verification Table */}
            <section className="bento-card buddy-roster-card">
              <header className="buddy-roster-header">
                <div className="buddy-roster-title-group">
                  <span className="buddy-roster-icon" aria-hidden="true">
                    <Table2 size={17} strokeWidth={1.5} />
                  </span>

                  <div className="buddy-roster-headings">
                    <div className="buddy-roster-kicker-row">
                      <span className="mono-tag">{t('buddy.roster.kicker')}</span>
                      <span className="font-mono-label buddy-saved-pill tabular-nums">
                        {t('buddy.roster.countBadge', {
                          incoming: incomingParticipants.length,
                          local: localParticipants.length,
                        })}
                      </span>
                    </div>
                    <h2 className="font-editorial buddy-roster-title">
                      {t('buddy.roster.title')}
                    </h2>
                  </div>
                </div>

                <div className="buddy-roster-controls">
                  {/* Segmented Incoming | Local Filter Pill */}
                  <search
                    className="buddy-roster-filter tabular-nums"
                    aria-label={t('buddy.roster.filterAria')}
                  >
                    <div className="buddy-filter-pill-option">
                      <input
                        id={filterIncomingId}
                        type="radio"
                        name="roster_role_filter"
                        value="incoming"
                        checked={effectiveRosterRole === 'incoming'}
                        onChange={() => {
                          setRosterRoleFilter('incoming');
                          setIsRosterOpen(true);
                        }}
                      />
                      <label htmlFor={filterIncomingId}>
                        <Globe size={13} strokeWidth={1.5} aria-hidden="true" />
                        <span>
                          {t('buddy.roster.filterIncoming', {
                            count: incomingParticipants.length,
                          })}
                        </span>
                      </label>
                    </div>

                    <div className="buddy-filter-pill-option">
                      <input
                        id={filterLocalId}
                        type="radio"
                        name="roster_role_filter"
                        value="local"
                        checked={effectiveRosterRole === 'local'}
                        onChange={() => {
                          setRosterRoleFilter('local');
                          setIsRosterOpen(true);
                        }}
                      />
                      <label htmlFor={filterLocalId}>
                        <Users size={13} strokeWidth={1.5} aria-hidden="true" />
                        <span>
                          {t('buddy.roster.filterLocal', {
                            count: localParticipants.length,
                          })}
                        </span>
                      </label>
                    </div>
                  </search>

                  {/* Collapsible Toggle Button */}
                  <button
                    type="button"
                    className="btn buddy-roster-toggle"
                    aria-expanded={isRosterOpen}
                    aria-controls={rosterPanelId}
                    onClick={() => setIsRosterOpen((prev) => !prev)}
                  >
                    <span>
                      {isRosterOpen
                        ? t('buddy.roster.collapseBtn')
                        : t('buddy.roster.expandBtn')}
                    </span>
                    {isRosterOpen ? (
                      <ChevronUp size={15} strokeWidth={1.5} aria-hidden="true" />
                    ) : (
                      <ChevronDown size={15} strokeWidth={1.5} aria-hidden="true" />
                    )}
                  </button>
                </div>
              </header>

              {/* Collapsible Table Region */}
              {isRosterOpen && (
                <div
                  id={rosterPanelId}
                  className="buddy-roster-body hairline-top"
                >
                  {activeParticipants.length === 0 ? (
                    <p className="buddy-roster-empty">
                      {t('buddy.roster.emptyCohortRoster')}
                    </p>
                  ) : visibleRosterRows.length === 0 ? (
                    <p className="buddy-roster-empty">
                      {t('buddy.roster.emptyRoleRoster', {
                        role:
                          effectiveRosterRole === 'local'
                            ? t('buddy.uploader.roleLabelLocal')
                            : t('buddy.uploader.roleLabelIncoming'),
                      })}
                    </p>
                  ) : (
                    <div
                      tabIndex={0}
                      role="region"
                      aria-labelledby={rosterCaptionId}
                      className="buddy-roster-table-wrap"
                    >
                      <table className="buddy-roster-table">
                        <caption id={rosterCaptionId} className="sr-only">
                          {effectiveRosterRole === 'local'
                            ? t('buddy.roster.captionLocal')
                            : t('buddy.roster.captionIncoming')}
                        </caption>
                        <thead>
                          <tr>
                            <th scope="col">{t('buddy.roster.colName')}</th>
                            <th scope="col">{t('buddy.roster.colContact')}</th>
                            <th scope="col">{t('buddy.roster.colFaculty')}</th>
                            <th scope="col">{t('buddy.roster.colLanguages')}</th>
                            <th scope="col">{t('buddy.roster.colInterests')}</th>
                            <th scope="col" className="is-numeric">
                              {t('buddy.roster.colCapacity')}
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {visibleRosterRows.map((participant) => {
                            const hasContact = Boolean(
                              participant.contact &&
                                String(participant.contact).trim()
                            );
                            const languages = Array.isArray(participant.languages)
                              ? participant.languages
                              : [];
                            const interests = Array.isArray(participant.interests)
                              ? participant.interests
                              : [];
                            const capacityNum =
                              Number(participant.max_capacity) || 1;

                            return (
                              <tr key={participant.id}>
                                <th scope="row" className="buddy-cell-name">
                                  <span className="buddy-participant-name">
                                    {participant.full_name}
                                  </span>
                                  {participant.gender && (
                                    <span className="font-mono-label buddy-participant-sub">
                                      {participant.gender}
                                    </span>
                                  )}
                                </th>

                                <td
                                  data-label={t('buddy.roster.colContact')}
                                  className="buddy-cell-contact"
                                >
                                  {hasContact ? (
                                    <span className="font-mono-label buddy-contact-value tabular-nums">
                                      {participant.contact}
                                    </span>
                                  ) : (
                                    <span className="font-mono-label buddy-missing-contact-pill">
                                      <AlertTriangle
                                        size={12}
                                        strokeWidth={1.5}
                                        aria-hidden="true"
                                      />
                                      <span>
                                        {t('buddy.roster.missingContactBadge')}
                                      </span>
                                    </span>
                                  )}
                                </td>

                                <td
                                  data-label={t('buddy.roster.colFaculty')}
                                  className="buddy-cell-faculty"
                                >
                                  {participant.faculty ? (
                                    <span>{participant.faculty}</span>
                                  ) : (
                                    <span className="buddy-cell-muted">
                                      {t('buddy.roster.missingValue')}
                                    </span>
                                  )}
                                </td>

                                <td
                                  data-label={t('buddy.roster.colLanguages')}
                                  className="buddy-cell-tags"
                                >
                                  {languages.length > 0 ? (
                                    <div className="buddy-tag-list">
                                      {languages.map((langItem) => (
                                        <span
                                          key={langItem}
                                          className="font-mono-label buddy-table-chip is-lang"
                                        >
                                          {langItem}
                                        </span>
                                      ))}
                                    </div>
                                  ) : (
                                    <span className="buddy-cell-muted">
                                      {t('buddy.roster.missingValue')}
                                    </span>
                                  )}
                                </td>

                                <td
                                  data-label={t('buddy.roster.colInterests')}
                                  className="buddy-cell-tags"
                                >
                                  {interests.length > 0 ? (
                                    <div className="buddy-tag-list">
                                      {interests.map((interestItem) => (
                                        <span
                                          key={interestItem}
                                          className="buddy-table-chip"
                                        >
                                          {interestItem}
                                        </span>
                                      ))}
                                    </div>
                                  ) : (
                                    <span className="buddy-cell-muted">
                                      {t('buddy.roster.missingValue')}
                                    </span>
                                  )}
                                </td>

                                <td
                                  data-label={t('buddy.roster.colCapacity')}
                                  className="buddy-cell-capacity tabular-nums"
                                >
                                  <span className="font-mono-label buddy-capacity-pill">
                                    {effectiveRosterRole === 'local'
                                      ? t('buddy.roster.capacityUnit', {
                                          count: capacityNum,
                                        })
                                      : capacityNum}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Step 2: Compatibility Weights & Run Auto-Matching (Phase 8.3) */}
            <MatchingRulesBar
              weights={draftWeights}
              onWeightChange={handleWeightChange}
              onResetWeights={handleResetWeights}
              onSaveWeights={handleSaveWeights}
              onRunMatching={handleRunMatching}
              hasUnsavedChanges={hasUnsavedWeights}
              isSavingWeights={isSavingWeights}
              isRunning={isRunningMatch}
              lockedCount={lockedMatchCount}
              hasBothRosters={
                incomingParticipants.length > 0 && localParticipants.length > 0
              }
              canManageMatches={canManageMatches}
            />

            {/* Step 3: Interactive Match Review Board & Unmatched Queue (Phase 8.4) */}
            <div className="buddy-review-layout">
              <MatchBoard
                cohort={selectedCohort}
                matches={activeMatches}
                participantsById={participantsById}
                avgScore={activeStats.avgScore}
                busyMatchId={busyMatchId}
                isLockingAll={isLockingAll}
                canManageMatches={canManageMatches}
                onToggleLock={handleToggleLockMatch}
                onLockAllProposed={handleLockAllProposed}
                onOpenSwap={handleOpenSwapModal}
                onUnmatch={handleUnmatchPair}
              />

              <UnmatchedDrawer
                unmatchedIncoming={unmatchedIncoming}
                availableLocals={availableLocals}
                hasIncomingRoster={incomingParticipants.length > 0}
                canManageMatches={canManageMatches}
                onAssignBuddy={(student) => handleOpenSwapModal(student, null)}
              />
            </div>
          </>
        )}
      </div>

      {/* Portaled New Cohort Creation Dialog */}
      {canManageCohorts && (
        <NewCohortModal
          isOpen={isNewModalOpen}
          onClose={() => setIsNewModalOpen(false)}
          onCreated={handleCohortCreated}
        />
      )}

      {/* Portaled Manual Swap / Assign Buddy Dialog */}
      {canManageMatches && (
        <SwapBuddyModal
          isOpen={Boolean(swapTarget)}
          incomingStudent={swapTarget?.incomingStudent ?? null}
          currentLocalBuddy={swapTarget?.currentLocalBuddy ?? null}
          localBuddies={localParticipants}
          matches={activeMatches}
          weights={draftWeights}
          isSubmitting={isSavingSwap}
          onConfirmSwap={handleAssignOrSwapBuddy}
          onClose={() => setSwapTarget(null)}
        />
      )}
    </main>
  );
}
