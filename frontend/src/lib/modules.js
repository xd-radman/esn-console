/**
 * modules.js — Central ESN Console Suite Module Registry
 * Defines all active and upcoming top-level ESN management modules, their base
 * client routes, Lucide icon identifiers, required permission keys, and
 * bilingual (`en` / `tr`) titles and subtitles.
 */

import {
  BarChart3,
  LayoutGrid,
  Users,
} from 'lucide-react';

// Map `iconKey` strings in `SUITE_MODULES` to 1.5px monochrome Lucide components
export const MODULE_ICON_MAP = {
  LayoutGrid,
  BarChart3,
  Users,
};

// Ordered registry of active ESN Console Suite modules (register future modules here)
export const SUITE_MODULES = [
  {
    id: 'analytics',
    route: '/analytics',
    iconKey: 'BarChart3',
    active: true,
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
];

/**
 * Returns all active suite modules that the current user is permitted to open
 * given `AuthContext.hasPermission`.
 */
export function getAccessibleModules(hasPermission) {
  return SUITE_MODULES.filter((mod) => {
    if (!mod.active) {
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
 * Resolves the active `SUITE_MODULES` definition matching a URL pathname
 * (e.g. `/analytics` or `/analytics/project/...`), or `null` on Suite Home (`/`).
 */
export function getActiveModuleByPath(pathname = '') {
  const normalizedPath = String(pathname || '').trim();
  return (
    SUITE_MODULES.find(
      (mod) =>
        mod.active &&
        (normalizedPath === mod.route ||
          normalizedPath.startsWith(`${mod.route}/`))
    ) ?? null
  );
}
