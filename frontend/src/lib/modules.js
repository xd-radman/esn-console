/**
 * modules.js — Central ESN Console Suite Module Registry
 * Defines all active and upcoming top-level ESN management modules, their base
 * client routes, Lucide icon identifiers, required permission keys, and
 * bilingual (`en` / `tr`) titles and subtitles.
 */

import {
  BarChart3,
  CalendarCheck,
  LayoutGrid,
  Megaphone,
  Users,
  Wallet,
} from 'lucide-react';

// Map `iconKey` strings in `SUITE_MODULES` to 1.5px monochrome Lucide components
export const MODULE_ICON_MAP = {
  LayoutGrid,
  BarChart3,
  Users,
  Wallet,
  CalendarCheck,
  Megaphone,
};

// Ordered registry of active and planned ESN Console Suite modules
export const SUITE_MODULES = [
  {
    id: 'analytics',
    route: '/analytics',
    iconKey: 'BarChart3',
    active: true,
    comingSoon: false,
    permission: 'view_analytics',
    en: {
      title: 'Survey & ML Analytics',
      subtitle: 'Dynamic event surveys, Bento charts & predictive insights',
    },
    tr: {
      title: 'Anket ve ML Analitiği',
      subtitle: 'Dinamik etkinlik anketleri, Bento grafikler ve tahmin analizleri',
    },
  },
  {
    id: 'buddy_matcher',
    route: '/buddy-matcher',
    iconKey: 'Users',
    active: true,
    comingSoon: false,
    permission: 'view_buddy_system',
    en: {
      title: 'Buddy Matching System',
      subtitle: 'Pair incoming Erasmus students with local buddies',
    },
    tr: {
      title: 'Buddy Eşleştirme Sistemi',
      subtitle: 'Gelen Erasmus öğrencilerini yerel buddy’lerle eşleştirin',
    },
  },
  {
    id: 'finance',
    route: '/finance',
    iconKey: 'Wallet',
    active: false,
    comingSoon: true,
    permission: null,
    en: {
      title: 'Treasury & Budgets',
      subtitle: 'Event budgets, ticket revenue & reimbursement tracking',
    },
    tr: {
      title: 'Hazine ve Bütçe',
      subtitle: 'Etkinlik bütçeleri, bilet gelirleri ve harcama takibi',
    },
  },
  {
    id: 'events',
    route: '/events',
    iconKey: 'CalendarCheck',
    active: false,
    comingSoon: true,
    permission: null,
    en: {
      title: 'Event Logistics',
      subtitle: 'Run-of-show checklists, venues & trip coordination',
    },
    tr: {
      title: 'Etkinlik Lojistiği',
      subtitle: 'Etkinlik akış listeleri, mekanlar ve gezi koordinasyonu',
    },
  },
  {
    id: 'comms',
    route: '/comms',
    iconKey: 'Megaphone',
    active: false,
    comingSoon: true,
    permission: null,
    en: {
      title: 'CM Recap Studio',
      subtitle: 'Post-event social recap cards & announcement kits',
    },
    tr: {
      title: 'İletişim ve Özet Stüdyosu',
      subtitle: 'Etkinlik sonrası sosyal medya özet kartları ve duyuru kitleri',
    },
  },
];

/**
 * Returns all active (non-`comingSoon`) suite modules that the current user is
 * permitted to open given `AuthContext.hasPermission`.
 */
export function getAccessibleModules(hasPermission) {
  return SUITE_MODULES.filter((mod) => {
    if (!mod.active || mod.comingSoon) {
      return false;
    }
    if (!mod.permission) {
      return true;
    }
    return typeof hasPermission === 'function'
      ? Boolean(hasPermission(mod.permission))
      : false;
  });
}

/**
 * Returns all planned `comingSoon` modules for the Suite Home roadmap strip.
 */
export function getUpcomingModules() {
  return SUITE_MODULES.filter((mod) => Boolean(mod.comingSoon));
}

/**
 * Resolves the active `SUITE_MODULES` definition matching a URL pathname
 * (e.g. `/analytics` or `/analytics/project/...`), or `null` on Suite Home (`/`).
 */
export function getActiveModuleByPath(pathname = '') {
  const normalizedPath = String(pathname || '').trim();
  return (
    SUITE_MODULES.find(
      (mod) =>
        mod.active &&
        !mod.comingSoon &&
        (normalizedPath === mod.route ||
          normalizedPath.startsWith(`${mod.route}/`))
    ) ?? null
  );
}
