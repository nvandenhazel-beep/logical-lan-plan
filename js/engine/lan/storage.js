/**
 * Opslag-adapter voor LAN-PLAN (localStorage + optionele callback/hook voor compagnieserver).
 */

import { createInitialProgress } from './progress.js';

export const DEFAULT_STORAGE_KEY = 'lan_plan_v1';

function getSafeLocalStorage() {
  try {
    return typeof globalThis !== 'undefined' ? globalThis.localStorage : null;
  } catch {
    return null;
  }
}

export function createStorageAdapter({
  storageKey = DEFAULT_STORAGE_KEY,
  storage = getSafeLocalStorage(),
  onSync = null,
} = {}) {
  function load() {
    if (!storage) return createInitialProgress();
    try {
      const raw = storage.getItem(storageKey);
      if (!raw) return createInitialProgress();
      const parsed = JSON.parse(raw);
      return {
        ...createInitialProgress(),
        ...parsed,
        completed: parsed.completed || {},
        endless: parsed.endless || {},
      };
    } catch {
      return createInitialProgress();
    }
  }

  function save(progress) {
    if (storage) {
      try {
        storage.setItem(storageKey, JSON.stringify(progress));
      } catch {
        // Negeer quota/private-mode fouten gracieus
      }
    }
    if (typeof onSync === 'function') {
      try {
        onSync(progress);
      } catch {
        // Sync-fout blokkeert lokale gameplay niet
      }
    }
    return progress;
  }

  function clear() {
    if (storage) {
      try {
        storage.removeItem(storageKey);
      } catch {
        // Negeer
      }
    }
    return createInitialProgress();
  }

  return { load, save, clear };
}
