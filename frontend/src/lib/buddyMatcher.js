/**
 * buddyMatcher.js — Buddy Matching CSV Parsing, Column Mapping & Normalization
 * Pure helper utilities for Phase 8.2 Dual-CSV participant ingestion:
 * - `splitMultiValue(raw)`: normalizes comma/semicolon/slash-delimited lists.
 * - `autoDetectBuddyMapping(headers, role)`: guesses EN/TR CSV header mappings.
 * - `mapCsvRowsToParticipants(rows, mapping, cohortId, role)`: builds validated
 *   `public.buddy_participants` insert payloads and data-quality warning counts.
 * (Compatibility scoring & greedy assignment engine will be added here in Step 8.3.)
 */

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
