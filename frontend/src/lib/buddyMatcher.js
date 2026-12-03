/**
 * buddyMatcher.js — Buddy Matching CSV Parsing, Column Mapping & Normalization
 * Pure helper utilities for Phase 8.2 Dual-CSV participant ingestion:
 * - `splitMultiValue(raw)`: normalizes comma/semicolon/slash-delimited lists.
 * - `autoDetectBuddyMapping(headers, role)`: guesses EN/TR CSV header mappings.
 * - `mapCsvRowsToParticipants(rows, mapping, cohortId, role)`: builds validated
 *   `public.buddy_participants` insert payloads and data-quality warning counts.
 * Phase 8.3 Compatibility Scoring & Assignment Engine (pure & deterministic):
 * - `DEFAULT_MATCH_WEIGHTS`, `normalizeToken`, `sanitizeMatchWeights`
 * - `scoreBuddyPair(incoming, local, weights)`: language hard constraint +
 *   weighted language / interest / faculty / preference soft score (0–100).
 * - `runBuddyMatching({...})`: preserves locked pairs, then runs a greedy,
 *   load-balanced assignment pass over all eligible candidate pairs.
 * - `parseMatchReason(reason)`: decodes `match_reasons` codes for bilingual UI.
 * Phase 8.4 Review, Export & Intro helpers:
 * - `getSharedLanguages`, `getRankedCandidateBuddies` (Swap / Manual Assign ranking)
 * - `buildWhatsAppIntroMessage` (EN / TR / bilingual plain-text intros)
 * - `buildMatchesCsv` + `exportMatchesToCsv` (PapaParse CSV download)
 */

import Papa from 'papaparse';

// Turkish character folding table for reliable case-insensitive EN/TR header matching
const TR_FOLD_MAP = {
  ç: 'c',
  Ç: 'c',
  ğ: 'g',
  Ğ: 'g',
  ı: 'i',
  İ: 'i',
  ö: 'o',
  Ö: 'o',
  ş: 's',
  Ş: 's',
  ü: 'u',
  Ü: 'u',
};

// Ordered field keys supported by the Flexible Column Mapper per participant role
export const INCOMING_MAPPING_FIELDS = [
  'full_name',
  'contact',
  'languages',
  'faculty',
  'interests',
  'gender',
  'notes',
];

export const LOCAL_MAPPING_FIELDS = [
  'full_name',
  'contact',
  'languages',
  'faculty',
  'interests',
  'gender',
  'max_capacity',
  'notes',
];

// Ranked exact & substring header patterns (ASCII-folded) for auto-detection
const HEADER_PATTERNS = {
  full_name: {
    exact: [
      'full name',
      'fullname',
      'name',
      'student name',
      'buddy name',
      'ad soyad',
      'adi soyadi',
      'ad-soyad',
      'isim soyisim',
      'isim',
      'tam ad',
    ],
    partial: ['full name', 'ad soyad', 'isim', 'name'],
  },
  contact: {
    exact: [
      'whatsapp',
      'whatsapp contact',
      'whatsapp number',
      'phone',
      'phone number',
      'contact',
      'email',
      'e-mail',
      'telefon',
      'iletisim',
      'cep telefonu',
      'eposta',
      'e-posta',
    ],
    partial: [
      'whatsapp',
      'phone',
      'telefon',
      'contact',
      'iletisim',
      'e-mail',
      'email',
      'eposta',
    ],
  },
  languages: {
    exact: [
      'spoken languages',
      'languages',
      'language',
      'diller',
      'dil',
      'konusulan diller',
      'yabanci diller',
    ],
    partial: ['language', 'spoken', 'diller', 'dil'],
  },
  faculty: {
    exact: [
      'faculty',
      'department',
      'department / faculty',
      'faculty / department',
      'major',
      'fakulte',
      'bolum',
      'campus',
      'kampus',
    ],
    partial: [
      'faculty',
      'department',
      'major',
      'bolum',
      'fakulte',
      'campus',
      'kampus',
    ],
  },
  interests: {
    exact: [
      'interests',
      'interest',
      'hobbies',
      'hobby',
      'interests & hobbies',
      'hobbies & interests',
      'ilgi alanlari',
      'hobiler',
      'hobi',
    ],
    partial: ['interest', 'hobby', 'hobbies', 'ilgi', 'hobi'],
  },
  gender: {
    exact: [
      'gender',
      'preference',
      'gender / preference',
      'cinsiyet',
      'tercih',
    ],
    partial: ['gender', 'preference', 'cinsiyet', 'tercih'],
  },
  max_capacity: {
    exact: [
      'max buddies',
      'max incoming buddies',
      'max capacity',
      'capacity',
      'kontenjan',
      'kac ogrenci',
      'maksimum buddy',
    ],
    partial: [
      'capacity',
      'max',
      'how many',
      'kac ogrenci',
      'kac buddy',
      'kontenjan',
    ],
  },
  notes: {
    exact: [
      'notes',
      'note',
      'bio',
      'about',
      'notlar',
      'not',
      'aciklama',
      'hakkinda',
    ],
    partial: ['notes', 'bio', 'about', 'aciklama', 'hakkinda', 'not'],
  },
};

/**
 * Folds Turkish diacritics and punctuation into clean lowercase ASCII tokens
 * so English and Turkish CSV column headers match reliably.
 */
function normalizeHeaderToken(rawHeader) {
  return String(rawHeader ?? '')
    .replace(/[çÇğĞıİöÖşŞüÜ]/g, (ch) => TR_FOLD_MAP[ch] ?? ch)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Splits comma, semicolon, or slash-separated strings (e.g. `"English, Turkish; Spanish"`
 * or `"Coffee, Hiking / Gaming"`) into a deduplicated array of trimmed non-empty strings.
 */
export function splitMultiValue(raw) {
  if (raw === null || raw === undefined) {
    return [];
  }

  const rawItems = Array.isArray(raw)
    ? raw.flatMap((entry) => String(entry ?? '').split(/[,;/]+/))
    : String(raw).split(/[,;/]+/);

  const seen = new Set();
  const result = [];

  for (const piece of rawItems) {
    const trimmed = piece.trim().replace(/\s+/g, ' ');
    if (!trimmed) {
      continue;
    }
    const dedupeKey = trimmed.toLocaleLowerCase('tr-TR');
    if (!seen.has(dedupeKey)) {
      seen.add(dedupeKey);
      result.push(trimmed);
    }
  }

  return result;
}

/**
 * Inspects CSV column headers (case-insensitive, EN & TR) and guesses the best
 * header name for each `buddy_participants` field without reusing headers.
 */
export function autoDetectBuddyMapping(headers = [], role = 'incoming') {
  const cleanHeaders = (Array.isArray(headers) ? headers : [])
    .map((h) => String(h ?? '').trim())
    .filter(Boolean);

  const normalizedHeaders = cleanHeaders.map((original) => ({
    original,
    normalized: normalizeHeaderToken(original),
  }));

  const targetFields =
    role === 'local' ? LOCAL_MAPPING_FIELDS : INCOMING_MAPPING_FIELDS;

  const mapping = {
    full_name: '',
    contact: '',
    languages: '',
    faculty: '',
    interests: '',
    gender: '',
    notes: '',
    ...(role === 'local' ? { max_capacity: '' } : {}),
  };

  const usedOriginals = new Set();

  // Pass 1: Exact normalized matches get highest priority across all fields
  for (const fieldKey of targetFields) {
    const rules = HEADER_PATTERNS[fieldKey];
    if (!rules) {
      continue;
    }
    const exactMatch = normalizedHeaders.find(
      (col) =>
        !usedOriginals.has(col.original) &&
        rules.exact.includes(col.normalized)
    );
    if (exactMatch) {
      mapping[fieldKey] = exactMatch.original;
      usedOriginals.add(exactMatch.original);
    }
  }

  // Pass 2: Substring / word-boundary matches for any remaining unmapped fields
  for (const fieldKey of targetFields) {
    if (mapping[fieldKey]) {
      continue;
    }
    const rules = HEADER_PATTERNS[fieldKey];
    if (!rules) {
      continue;
    }

    const partialMatch = normalizedHeaders.find((col) => {
      if (usedOriginals.has(col.original)) {
        return false;
      }
      return rules.partial.some((needle) => {
        if (needle.length <= 3) {
          // Short tokens like `not`, `dil`, `max` require word boundaries to avoid false hits
          const words = col.normalized.split(' ');
          return words.includes(needle);
        }
        return col.normalized.includes(needle);
      });
    });

    if (partialMatch) {
      mapping[fieldKey] = partialMatch.original;
      usedOriginals.add(partialMatch.original);
    }
  }

  return mapping;
}

/**
 * Transforms parsed PapaParse CSV rows into clean `public.buddy_participants`
 * insert payloads, computing missing-contact, missing-language, and skipped counts.
 */
export function mapCsvRowsToParticipants(
  rows = [],
  mapping = {},
  cohortId,
  role = 'incoming'
) {
  const normalizedRole = role === 'local' ? 'local' : 'incoming';
  const safeRows = Array.isArray(rows) ? rows : [];

  const participants = [];
  let missingContactCount = 0;
  let missingLanguageCount = 0;
  let skippedCount = 0;

  for (const row of safeRows) {
    if (!row || typeof row !== 'object') {
      skippedCount += 1;
      continue;
    }

    // Skip rows where every CSV cell is empty/whitespace
    const hasAnyContent = Object.values(row).some(
      (val) => val !== null && val !== undefined && String(val).trim() !== ''
    );
    if (!hasAnyContent) {
      skippedCount += 1;
      continue;
    }

    const fullName = mapping.full_name
      ? String(row[mapping.full_name] ?? '').trim()
      : '';
    if (!fullName) {
      skippedCount += 1;
      continue;
    }

    const contact = mapping.contact
      ? String(row[mapping.contact] ?? '').trim()
      : '';
    const gender = mapping.gender
      ? String(row[mapping.gender] ?? '').trim()
      : '';
    const faculty = mapping.faculty
      ? String(row[mapping.faculty] ?? '').trim()
      : '';
    const languages = mapping.languages
      ? splitMultiValue(row[mapping.languages])
      : [];
    const interests = mapping.interests
      ? splitMultiValue(row[mapping.interests])
      : [];
    const notes = mapping.notes
      ? String(row[mapping.notes] ?? '').trim()
      : '';

    let maxCapacity = 1;
    if (normalizedRole === 'local' && mapping.max_capacity) {
      const rawCap = String(row[mapping.max_capacity] ?? '').trim();
      const parsedCap = Number.parseInt(rawCap, 10);
      if (Number.isFinite(parsedCap) && parsedCap >= 1) {
        maxCapacity = Math.min(10, Math.max(1, parsedCap));
      }
    }

    if (!contact) {
      missingContactCount += 1;
    }
    if (languages.length === 0) {
      missingLanguageCount += 1;
    }

    participants.push({
      cohort_id: cohortId,
      role: normalizedRole,
      full_name: fullName,
      contact,
      gender,
      faculty,
      languages,
      interests,
      max_capacity: maxCapacity,
      notes,
      raw_data: { ...row },
    });
  }

  return {
    participants,
    missingContactCount,
    missingLanguageCount,
    skippedCount,
  };
}

/* ==========================================================================
   Phase 8.3 — Compatibility Scoring & Assignment Engine
   ========================================================================== */

// Default cohort compatibility weights (mirrors `buddy_cohorts.weights` defaults)
export const DEFAULT_MATCH_WEIGHTS = Object.freeze({
  language: 30,
  interests: 30,
  faculty: 25,
  preference: 15,
});

// Ordered weight keys rendered by `MatchingRulesBar.jsx`
export const MATCH_WEIGHT_KEYS = ['language', 'interests', 'faculty', 'preference'];

// `match_reasons` (`text[]`) codes, stored as `code` or `code:value` for bilingual display
export const MATCH_REASON_CODES = Object.freeze({
  language: 'lang',
  languageMissing: 'lang_missing',
  interestSingle: 'interest',
  interestsMany: 'interests',
  facultySame: 'faculty_same',
  facultyRelated: 'faculty_related',
  preferenceMatch: 'pref_match',
});

// Generic words ignored when detecting "related" faculties (e.g. `Faculty of ...`)
const FACULTY_STOP_WORDS = new Set([
  'of',
  'and',
  'the',
  'for',
  'faculty',
  'department',
  'dept',
  'school',
  'studies',
  'science',
  'sciences',
  've',
  'fakulte',
  'fakultesi',
  'bolum',
  'bolumu',
  'bilimleri',
]);

// Gender identity & preference keyword patterns (EN + ASCII-folded TR)
const FEMALE_PATTERN = /\b(female|woman|women|girl|kadin|kiz|bayan)\b/;
const MALE_PATTERN = /\b(male|man|men|boy|erkek|bay)\b/;
const PREFERENCE_CUE_PATTERN = /\b(prefer|prefers|preferred|preference|tercih|only|sadece|istiyorum)\b/;
const NEUTRAL_PREFERENCE_PATTERN =
  /(no preference|not important|doesn'?t matter|any gender|either|farketmez|fark etmez|tercih yok|tercihim yok|herhangi)/;
const SAME_GENDER_PATTERN = /(same gender|same sex|ayni cinsiyet)/;

/**
 * Lowercases, trims, collapses whitespace, and folds Turkish diacritics so
 * values like `Türkçe ` and `turkce` compare reliably.
 */
export function normalizeToken(str) {
  return String(str ?? '')
    .replace(/[çÇğĞıİöÖşŞüÜ]/g, (ch) => TR_FOLD_MAP[ch] ?? ch)
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Returns a clean `{ language, interests, faculty, preference }` weights object
 * with every value clamped to `0–100` (falling back to defaults when invalid).
 */
export function sanitizeMatchWeights(weights) {
  const source = weights && typeof weights === 'object' ? weights : {};
  const result = {};
  for (const key of MATCH_WEIGHT_KEYS) {
    const num = Number(source[key]);
    result[key] = Number.isFinite(num)
      ? Math.min(100, Math.max(0, Math.round(num)))
      : DEFAULT_MATCH_WEIGHTS[key];
  }
  return result;
}

/**
 * Decodes a stored `match_reasons` entry (`code` or `code:value`) into
 * `{ type, value }` so the UI can render localized reason tags.
 */
export function parseMatchReason(reason) {
  const raw = String(reason ?? '');
  const sepIndex = raw.indexOf(':');
  if (sepIndex === -1) {
    return { type: raw, value: '' };
  }
  return { type: raw.slice(0, sepIndex), value: raw.slice(sepIndex + 1) };
}

// Builds a Map of normalized token -> first original label (deduplicated)
function buildTokenMap(values) {
  const map = new Map();
  const list = Array.isArray(values) ? values : splitMultiValue(values);
  for (const item of list) {
    const key = normalizeToken(item);
    if (key && !map.has(key)) {
      map.set(key, String(item).trim());
    }
  }
  return map;
}

// Extracts meaningful faculty keywords (length >= 3, excluding generic words)
function facultyKeywords(normalizedFaculty) {
  return new Set(
    normalizedFaculty
      .split(/[^a-z0-9]+/)
      .filter((word) => word.length >= 3 && !FACULTY_STOP_WORDS.has(word))
  );
}

// Reads a participant's declared gender identity from the `gender` column only
function extractGenderIdentity(participant) {
  const text = normalizeToken(participant?.gender);
  if (!text || PREFERENCE_CUE_PATTERN.test(text) || NEUTRAL_PREFERENCE_PATTERN.test(text)) {
    return null;
  }
  if (FEMALE_PATTERN.test(text)) {
    return 'female';
  }
  if (MALE_PATTERN.test(text)) {
    return 'male';
  }
  return null;
}

// Reads an explicit buddy gender preference (`female` | `male` | `same`) from `gender` + `notes`
function extractGenderPreference(participant) {
  const text = normalizeToken(`${participant?.gender ?? ''} ${participant?.notes ?? ''}`);
  if (!text || NEUTRAL_PREFERENCE_PATTERN.test(text)) {
    return null;
  }
  if (SAME_GENDER_PATTERN.test(text)) {
    return 'same';
  }
  if (!PREFERENCE_CUE_PATTERN.test(text)) {
    return null;
  }
  if (FEMALE_PATTERN.test(text)) {
    return 'female';
  }
  if (MALE_PATTERN.test(text)) {
    return 'male';
  }
  return null;
}

/**
 * Scores the gender / social preference dimension:
 * `1.0` when every stated preference is satisfied, `0.5` when neutral or
 * unverifiable, `0` when a stated preference is explicitly contradicted.
 */
function scorePreference(incoming, local) {
  const incomingIdentity = extractGenderIdentity(incoming);
  const localIdentity = extractGenderIdentity(local);

  const statedPreferences = [
    { pref: extractGenderPreference(incoming), selfId: incomingIdentity, otherId: localIdentity },
    { pref: extractGenderPreference(local), selfId: localIdentity, otherId: incomingIdentity },
  ].filter((entry) => entry.pref);

  if (statedPreferences.length === 0) {
    return { subScore: 0.5, matched: false };
  }

  let satisfiedCount = 0;
  for (const { pref, selfId, otherId } of statedPreferences) {
    const wanted = pref === 'same' ? selfId : pref;
    if (!wanted || !otherId) {
      continue; // Unknown identity: treat as neutral rather than a mismatch
    }
    if (wanted !== otherId) {
      return { subScore: 0, matched: false };
    }
    satisfiedCount += 1;
  }

  return satisfiedCount === statedPreferences.length
    ? { subScore: 1, matched: true }
    : { subScore: 0.5, matched: false };
}

/**
 * Scores one Incoming ↔ Local pair.
 * - Hard constraint: if both list languages but share none -> ineligible.
 * - Soft score: weighted language, Jaccard interests, faculty, and preference
 *   sub-scores normalized to `0–100` by the active weight sum.
 * Returns `{ eligible, score, reasons }` (`reasons` are `match_reasons` codes).
 */
export function scoreBuddyPair(incoming, local, weights = DEFAULT_MATCH_WEIGHTS) {
  const w = sanitizeMatchWeights(weights);
  const reasons = [];

  // 1. Language overlap (hard constraint + soft sub-score)
  const incomingLangs = buildTokenMap(incoming?.languages);
  const localLangs = buildTokenMap(local?.languages);
  const sharedLangKeys = [...incomingLangs.keys()].filter((key) => localLangs.has(key));

  if (incomingLangs.size > 0 && localLangs.size > 0 && sharedLangKeys.length === 0) {
    return { eligible: false, score: 0, reasons: [] };
  }

  let languageScore = 0;
  if (sharedLangKeys.length >= 2) {
    languageScore = 1;
  } else if (sharedLangKeys.length === 1) {
    languageScore = 0.75;
  }

  if (sharedLangKeys.length > 0) {
    const label = sharedLangKeys
      .slice(0, 2)
      .map((key) => incomingLangs.get(key))
      .join(' + ');
    reasons.push(`${MATCH_REASON_CODES.language}:${label}`);
  } else {
    // One side left languages blank: allowed, but flagged with a 0 language sub-score
    reasons.push(MATCH_REASON_CODES.languageMissing);
  }

  // 2. Jaccard interest similarity (sqrt curve rewards partial overlap generously)
  const incomingInterests = buildTokenMap(incoming?.interests);
  const localInterests = buildTokenMap(local?.interests);
  const sharedInterestKeys = [...incomingInterests.keys()].filter((key) =>
    localInterests.has(key)
  );
  const unionSize = new Set([...incomingInterests.keys(), ...localInterests.keys()]).size;
  const jaccard = unionSize > 0 ? sharedInterestKeys.length / unionSize : 0;
  const interestScore = Math.sqrt(jaccard);

  if (sharedInterestKeys.length === 1) {
    reasons.push(
      `${MATCH_REASON_CODES.interestSingle}:${incomingInterests.get(sharedInterestKeys[0])}`
    );
  } else if (sharedInterestKeys.length >= 2) {
    reasons.push(`${MATCH_REASON_CODES.interestsMany}:${sharedInterestKeys.length}`);
  }

  // 3. Faculty match (exact = 1.0, shared keyword = 0.6)
  const incomingFaculty = normalizeToken(incoming?.faculty);
  const localFaculty = normalizeToken(local?.faculty);
  let facultyScore = 0;

  if (incomingFaculty && localFaculty) {
    if (incomingFaculty === localFaculty) {
      facultyScore = 1;
      reasons.push(`${MATCH_REASON_CODES.facultySame}:${String(incoming.faculty).trim()}`);
    } else {
      const localWords = facultyKeywords(localFaculty);
      const hasRelatedWord = [...facultyKeywords(incomingFaculty)].some((word) =>
        localWords.has(word)
      );
      if (hasRelatedWord) {
        facultyScore = 0.6;
        reasons.push(MATCH_REASON_CODES.facultyRelated);
      }
    }
  }

  // 4. Gender / social preference
  const preference = scorePreference(incoming, local);
  if (preference.matched) {
    reasons.push(MATCH_REASON_CODES.preferenceMatch);
  }

  // Weighted average normalized to 0–100 by the active weight sum
  const weightSum = w.language + w.interests + w.faculty + w.preference;
  const weightedTotal =
    w.language * languageScore +
    w.interests * interestScore +
    w.faculty * facultyScore +
    w.preference * preference.subScore;
  const finalScore = weightSum > 0 ? (weightedTotal / weightSum) * 100 : 0;

  return {
    eligible: true,
    score: Number(finalScore.toFixed(1)),
    reasons,
  };
}

// Deterministic string comparison for stable tie-breaking (locale-independent)
function compareIds(a, b) {
  const left = String(a);
  const right = String(b);
  if (left < right) {
    return -1;
  }
  return left > right ? 1 : 0;
}

// Local buddy capacity as a positive integer (defaults to 1)
function capacityOf(local) {
  const cap = Number.parseInt(local?.max_capacity, 10);
  return Number.isFinite(cap) && cap > 0 ? cap : 1;
}

/**
 * Runs the full cohort assignment:
 * 1. Preserves `locked` matches (consuming their buddy capacity).
 * 2. Scores every unassigned incoming × available local pair.
 * 3. Greedy pass by score desc; equal scores go to the least-loaded buddy first.
 * Returns `{ proposedMatches, lockedMatches, unmatchedIncoming, availableLocals, stats }`.
 */
export function runBuddyMatching({
  incomingStudents = [],
  localBuddies = [],
  existingMatches = [],
  weights = DEFAULT_MATCH_WEIGHTS,
} = {}) {
  const safeWeights = sanitizeMatchWeights(weights);
  const incomingList = (Array.isArray(incomingStudents) ? incomingStudents : []).filter(
    (row) => row && row.id != null
  );
  const localList = (Array.isArray(localBuddies) ? localBuddies : []).filter(
    (row) => row && row.id != null
  );

  const incomingIds = new Set(incomingList.map((row) => row.id));
  const localById = new Map(localList.map((row) => [row.id, row]));
  const loadByLocal = new Map(localList.map((row) => [row.id, 0]));
  const assignedIncoming = new Set();
  const remainingCapacity = (localId) =>
    capacityOf(localById.get(localId)) - (loadByLocal.get(localId) ?? 0);

  // 1. Preserve locked pairs referencing participants that still exist
  const lockedMatches = [];
  for (const match of Array.isArray(existingMatches) ? existingMatches : []) {
    if (
      !match ||
      match.status !== 'locked' ||
      !incomingIds.has(match.incoming_student_id) ||
      !localById.has(match.local_buddy_id) ||
      assignedIncoming.has(match.incoming_student_id)
    ) {
      continue;
    }
    assignedIncoming.add(match.incoming_student_id);
    loadByLocal.set(match.local_buddy_id, (loadByLocal.get(match.local_buddy_id) ?? 0) + 1);
    lockedMatches.push(match);
  }

  // 2. Score all eligible candidate pairs
  const candidates = [];
  for (const incoming of incomingList) {
    if (assignedIncoming.has(incoming.id)) {
      continue;
    }
    for (const local of localList) {
      if (remainingCapacity(local.id) <= 0) {
        continue;
      }
      const result = scoreBuddyPair(incoming, local, safeWeights);
      if (result.eligible) {
        candidates.push({
          incomingId: incoming.id,
          localId: local.id,
          score: result.score,
          reasons: result.reasons,
          used: false,
        });
      }
    }
  }

  candidates.sort(
    (a, b) =>
      b.score - a.score ||
      compareIds(a.localId, b.localId) ||
      compareIds(a.incomingId, b.incomingId)
  );

  // 3. Greedy + load-balancing pass over equal-score groups
  const proposedMatches = [];
  let groupStart = 0;
  while (groupStart < candidates.length) {
    let groupEnd = groupStart;
    while (
      groupEnd < candidates.length &&
      candidates[groupEnd].score === candidates[groupStart].score
    ) {
      groupEnd += 1;
    }
    const group = candidates.slice(groupStart, groupEnd);

    // Within a tie group, repeatedly pick the valid pair whose buddy has the fewest assignments
    let assignedInPass = true;
    while (assignedInPass) {
      assignedInPass = false;
      let best = null;
      for (const candidate of group) {
        if (
          candidate.used ||
          assignedIncoming.has(candidate.incomingId) ||
          remainingCapacity(candidate.localId) <= 0
        ) {
          continue;
        }
        if (!best || loadByLocal.get(candidate.localId) < loadByLocal.get(best.localId)) {
          best = candidate;
        }
      }

      if (best) {
        best.used = true;
        assignedIncoming.add(best.incomingId);
        loadByLocal.set(best.localId, (loadByLocal.get(best.localId) ?? 0) + 1);
        proposedMatches.push({
          incoming_student_id: best.incomingId,
          local_buddy_id: best.localId,
          compatibility_score: best.score,
          match_reasons: best.reasons,
          status: 'proposed',
        });
        assignedInPass = true;
      }
    }

    groupStart = groupEnd;
  }

  // Summaries for UI & toasts
  const unmatchedIncoming = incomingList.filter((row) => !assignedIncoming.has(row.id));
  const availableLocals = localList
    .map((row) => ({ ...row, remainingCapacity: remainingCapacity(row.id) }))
    .filter((row) => row.remainingCapacity > 0);

  const allScores = [
    ...proposedMatches.map((m) => m.compatibility_score),
    ...lockedMatches.map((m) => Number(m.compatibility_score) || 0),
  ];
  const avgScore =
    allScores.length > 0
      ? Number((allScores.reduce((sum, s) => sum + s, 0) / allScores.length).toFixed(1))
      : 0;

  return {
    proposedMatches,
    lockedMatches,
    unmatchedIncoming,
    availableLocals,
    stats: {
      matchedCount: proposedMatches.length + lockedMatches.length,
      proposedCount: proposedMatches.length,
      lockedCount: lockedMatches.length,
      avgScore,
      unmatchedCount: unmatchedIncoming.length,
    },
  };
}

/* ==========================================================================
   Phase 8.4 — Match Review, Manual Assignment, CSV Export & WhatsApp Intros
   ========================================================================== */

/**
 * Returns the original labels of languages shared by two participants
 * (normalized comparison, labels taken from the first participant).
 */
export function getSharedLanguages(first, second) {
  const firstLangs = buildTokenMap(first?.languages);
  const secondLangs = buildTokenMap(second?.languages);
  return [...firstLangs.keys()]
    .filter((key) => secondLangs.has(key))
    .map((key) => firstLangs.get(key));
}

// Original labels of interests shared by two participants
function getSharedInterests(first, second) {
  const firstInterests = buildTokenMap(first?.interests);
  const secondInterests = buildTokenMap(second?.interests);
  return [...firstInterests.keys()]
    .filter((key) => secondInterests.has(key))
    .map((key) => firstInterests.get(key));
}

// Counts current assignments per local buddy, optionally ignoring one incoming student's row
function countLoadsByLocal(matches, ignoreIncomingId = null) {
  const loads = new Map();
  for (const match of Array.isArray(matches) ? matches : []) {
    if (!match || (ignoreIncomingId != null && match.incoming_student_id === ignoreIncomingId)) {
      continue;
    }
    loads.set(match.local_buddy_id, (loads.get(match.local_buddy_id) ?? 0) + 1);
  }
  return loads;
}

/**
 * Ranks every local buddy for one incoming student (Swap / Manual Assign):
 * - Computes open capacity (`max_capacity - assigned`, ignoring the student's own row).
 * - Scores each buddy with `scoreBuddyPair`.
 * - Order: available & eligible (score desc) -> available without shared language
 *   -> full buddies (score desc). Each entry carries a `blockReason` flag.
 */
export function getRankedCandidateBuddies({
  incoming,
  localBuddies = [],
  matches = [],
  weights = DEFAULT_MATCH_WEIGHTS,
  excludeLocalId = null,
} = {}) {
  if (!incoming) {
    return [];
  }

  const loads = countLoadsByLocal(matches, incoming.id);

  const ranked = (Array.isArray(localBuddies) ? localBuddies : [])
    .filter((local) => local && local.id != null && local.id !== excludeLocalId)
    .map((local) => {
      const capacity = capacityOf(local);
      const assignedCount = loads.get(local.id) ?? 0;
      const openSlots = Math.max(0, capacity - assignedCount);
      const result = scoreBuddyPair(incoming, local, weights);
      const isFull = openSlots <= 0;

      let blockReason = null;
      if (isFull) {
        blockReason = 'full';
      } else if (!result.eligible) {
        blockReason = 'noSharedLanguage';
      }

      return {
        local,
        score: result.score,
        reasons: result.reasons,
        eligible: result.eligible,
        capacity,
        assignedCount,
        openSlots,
        isFull,
        blockReason,
        sharedLanguages: getSharedLanguages(incoming, local),
      };
    });

  // Rank tier: 0 = open & eligible, 1 = open but no shared language, 2 = full
  const tierOf = (entry) => {
    if (entry.isFull) {
      return 2;
    }
    return entry.eligible ? 0 : 1;
  };

  return ranked.sort(
    (a, b) =>
      tierOf(a) - tierOf(b) ||
      b.score - a.score ||
      compareIds(normalizeToken(a.local.full_name), normalizeToken(b.local.full_name)) ||
      compareIds(a.local.id, b.local.id)
  );
}

// Plain-text intro copy (zero UI emojis) for EN and TR
const INTRO_COPY = {
  en: {
    greeting: (incomingName, localName) => `Hello ${incomingName} and ${localName},`,
    welcome:
      'Welcome to the ESN Buddy Program! We are happy to introduce you to each other as buddies for this semester.',
    incomingRole: 'Incoming Erasmus Student',
    localRole: 'Local ESN Buddy',
    contact: 'Contact',
    faculty: 'Faculty',
    languages: 'Languages',
    notProvided: 'not provided',
    commonHeading: 'What you have in common:',
    sharedLanguages: (value) => `Shared languages: ${value}`,
    sharedInterests: (value) => `Shared interests: ${value}`,
    sameFaculty: (value) => `Same faculty: ${value}`,
    relatedFaculty: 'Related faculties',
    nudge: (localName, incomingName) =>
      `${localName}, please reach out to ${incomingName} to say hello and help with the first days in the city. A coffee on campus is a great start!`,
    signoff: 'Have a wonderful semester,',
    team: 'ESN Buddy Team',
  },
  tr: {
    greeting: (incomingName, localName) => `Merhaba ${incomingName} ve ${localName},`,
    welcome:
      'ESN Buddy Programına hoş geldiniz! Bu dönem buddy olarak sizi birbirinizle tanıştırmaktan mutluluk duyuyoruz.',
    incomingRole: 'Gelen Erasmus Öğrencisi',
    localRole: 'Yerel ESN Buddy',
    contact: 'İletişim',
    faculty: 'Fakülte',
    languages: 'Diller',
    notProvided: 'belirtilmedi',
    commonHeading: 'Ortak noktalarınız:',
    sharedLanguages: (value) => `Ortak diller: ${value}`,
    sharedInterests: (value) => `Ortak ilgi alanları: ${value}`,
    sameFaculty: (value) => `Aynı fakülte: ${value}`,
    relatedFaculty: 'İlgili fakülteler',
    nudge: (localName, incomingName) =>
      `${localName}, lütfen ${incomingName} ile iletişime geçip merhaba de ve şehirdeki ilk günlerinde yardımcı ol. Kampüste bir kahve harika bir başlangıç olur!`,
    signoff: 'Harika bir dönem geçirmeniz dileğiyle,',
    team: 'ESN Buddy Ekibi',
  },
};

function firstNameOf(participant) {
  const full = String(participant?.full_name ?? '').trim();
  return full.split(/\s+/)[0] || full;
}

function buildIntroBlock({ incoming, local, match, copy }) {
  const reasons = Array.isArray(match?.match_reasons) ? match.match_reasons : [];
  const parsedReasons = reasons.map(parseMatchReason);

  const profileLines = (participant, role) => {
    const langs = Array.isArray(participant?.languages) ? participant.languages : [];
    return [
      `${participant?.full_name ?? ''} (${role})`,
      `${copy.contact}: ${participant?.contact || copy.notProvided}`,
      `${copy.faculty}: ${participant?.faculty || copy.notProvided}`,
      `${copy.languages}: ${langs.length > 0 ? langs.join(', ') : copy.notProvided}`,
    ];
  };

  const commonLines = [];
  const sharedLangs = getSharedLanguages(incoming, local);
  const langReason = parsedReasons.find((r) => r.type === MATCH_REASON_CODES.language);
  if (sharedLangs.length > 0 || langReason?.value) {
    commonLines.push(
      copy.sharedLanguages(sharedLangs.length > 0 ? sharedLangs.join(', ') : langReason.value)
    );
  }
  const sharedInterests = getSharedInterests(incoming, local);
  if (sharedInterests.length > 0) {
    commonLines.push(copy.sharedInterests(sharedInterests.join(', ')));
  }
  const sameFaculty = parsedReasons.find((r) => r.type === MATCH_REASON_CODES.facultySame);
  if (sameFaculty?.value) {
    commonLines.push(copy.sameFaculty(sameFaculty.value));
  } else if (parsedReasons.some((r) => r.type === MATCH_REASON_CODES.facultyRelated)) {
    commonLines.push(copy.relatedFaculty);
  }

  const incomingFirst = firstNameOf(incoming);
  const localFirst = firstNameOf(local);

  return [
    copy.greeting(incomingFirst, localFirst),
    '',
    copy.welcome,
    '',
    ...profileLines(incoming, copy.incomingRole),
    '',
    ...profileLines(local, copy.localRole),
    ...(commonLines.length > 0
      ? ['', copy.commonHeading, ...commonLines.map((line) => `- ${line}`)]
      : []),
    '',
    copy.nudge(localFirst, incomingFirst),
    '',
    copy.signoff,
    copy.team,
  ].join('\n');
}

/**
 * Generates a ready-to-paste plain-text WhatsApp introduction for one pair.
 * `lang`: `'en'` | `'tr'` | `'bilingual'` (EN block, divider, TR block).
 */
export function buildWhatsAppIntroMessage({ incoming, local, match, lang = 'en' } = {}) {
  if (lang === 'bilingual') {
    return [
      buildIntroBlock({ incoming, local, match, copy: INTRO_COPY.en }),
      '',
      '------------------------------',
      '',
      buildIntroBlock({ incoming, local, match, copy: INTRO_COPY.tr }),
    ].join('\n');
  }
  return buildIntroBlock({
    incoming,
    local,
    match,
    copy: INTRO_COPY[lang] ?? INTRO_COPY.en,
  });
}

function formatReasonForCsv(reason) {
  const { type, value } = parseMatchReason(reason);
  switch (type) {
    case MATCH_REASON_CODES.language:
      return value;
    case MATCH_REASON_CODES.languageMissing:
      return 'Language data missing';
    case MATCH_REASON_CODES.interestSingle:
      return `Shared: ${value}`;
    case MATCH_REASON_CODES.interestsMany:
      return `${value} Shared Interests`;
    case MATCH_REASON_CODES.facultySame:
      return `Same Faculty: ${value}`;
    case MATCH_REASON_CODES.facultyRelated:
      return 'Related Faculty';
    case MATCH_REASON_CODES.preferenceMatch:
      return 'Preference Match';
    default:
      return String(reason ?? '');
  }
}

function slugify(text) {
  return (
    normalizeToken(text)
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'cohort'
  );
}

/**
 * Builds the CSV text and filename for a cohort's matches (highest score first).
 */
export function buildMatchesCsv({ cohort, matches = [], participantsById } = {}) {
  const lookup = participantsById instanceof Map ? participantsById : new Map();
  const joinList = (list) => (Array.isArray(list) ? list.join(', ') : '');

  const rows = [...(Array.isArray(matches) ? matches : [])]
    .sort((a, b) => (Number(b.compatibility_score) || 0) - (Number(a.compatibility_score) || 0))
    .map((match) => {
      const incoming = lookup.get(match.incoming_student_id) ?? {};
      const local = lookup.get(match.local_buddy_id) ?? {};
      return {
        Status: match.status === 'locked' ? 'Locked' : 'Proposed',
        'Compatibility (%)': Number(match.compatibility_score) || 0,
        'Match Reasons': (Array.isArray(match.match_reasons) ? match.match_reasons : [])
          .map(formatReasonForCsv)
          .join('; '),
        'Incoming Name': incoming.full_name ?? '',
        'Incoming Contact': incoming.contact ?? '',
        'Incoming Faculty': incoming.faculty ?? '',
        'Incoming Languages': joinList(incoming.languages),
        'Local Buddy Name': local.full_name ?? '',
        'Local Buddy Contact': local.contact ?? '',
        'Local Buddy Faculty': local.faculty ?? '',
        'Local Buddy Languages': joinList(local.languages),
      };
    });

  const fields = [
    'Status',
    'Compatibility (%)',
    'Match Reasons',
    'Incoming Name',
    'Incoming Contact',
    'Incoming Faculty',
    'Incoming Languages',
    'Local Buddy Name',
    'Local Buddy Contact',
    'Local Buddy Faculty',
    'Local Buddy Languages',
  ];

  return {
    csv: Papa.unparse({ fields, data: rows.map((row) => fields.map((f) => row[f])) }),
    fileName: `${slugify(cohort?.title)}-buddy-matches.csv`,
    rowCount: rows.length,
  };
}

/**
 * Generates the cohort match CSV and triggers a browser download
 * (UTF-8 BOM so Excel renders Turkish characters correctly).
 */
export function exportMatchesToCsv({ cohort, matches = [], participantsById } = {}) {
  const { csv, fileName, rowCount } = buildMatchesCsv({ cohort, matches, participantsById });

  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);

  return { fileName, rowCount };
}
