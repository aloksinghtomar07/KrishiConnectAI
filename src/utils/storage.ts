import { createInitialAppState } from "../data/seedData";
import type { PersistedAppState } from "../types/agri";

const STORAGE_KEY = "krishiconnect_ai_state_v1";

export function loadAppState(): PersistedAppState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = createInitialAppState();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw) as PersistedAppState;
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.users) || !Array.isArray(parsed.listings)) {
      const initial = createInitialAppState();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    return parsed;
  } catch {
    return createInitialAppState();
  }
}

export function saveAppState(state: PersistedAppState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function resetDemoState(): PersistedAppState {
  const fresh = createInitialAppState();
  saveAppState(fresh);
  return fresh;
}
