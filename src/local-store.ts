/**
 * localStorage that never throws. Reading `localStorage` itself throws a
 * SecurityError when the browser blocks site data, and setItem throws when
 * the quota is full. Either way the game must keep running, so a value whose
 * write failed is kept in memory for the rest of the session.
 */
const overlay = new Map<string, string>();

function backing(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/** False when the browser blocks site data, so nothing outlives the tab. */
export function hasStorage(): boolean {
  return backing() !== null;
}

export function readItem(key: string): string | null {
  const pending = overlay.get(key);
  if (pending !== undefined) return pending;
  const storage = backing();
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

/** Returns false when the value only lives in memory for this session. */
export function writeItem(key: string, value: string): boolean {
  const storage = backing();
  if (storage) {
    try {
      storage.setItem(key, value);
      overlay.delete(key);
      return true;
    } catch {
      // Fall through and keep it in memory.
    }
  }
  overlay.set(key, value);
  return false;
}

/** Removes a value from storage and memory. Never throws. */
export function removeItem(key: string): void {
  overlay.delete(key);
  try {
    backing()?.removeItem(key);
  } catch {
    // Nothing to free, which is fine.
  }
}

/** sessionStorage, with the same never-throw rules. Lives only as long as the tab. */
export function readSessionItem(key: string): string | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeSessionItem(key: string, value: string): void {
  try {
    if (typeof sessionStorage !== "undefined") sessionStorage.setItem(key, value);
  } catch {
    // Blocked or full: the loop guard just won't remember, which is harmless.
  }
}
