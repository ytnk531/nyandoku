import { readSessionItem, writeSessionItem } from "./local-store.ts";

const KEY = "nyandoku-chunk-reload-at";
/** A second failure this soon after a recovery reload is a real outage: stop reloading. */
const LOOP_GUARD_MS = 30_000;

/**
 * A tab opened before a deploy still asks for the old hashed chunks, which the host and
 * the new service worker have already dropped. Vite reports that as `vite:preloadError`.
 * Reloading once picks up the new build (the game saves on pagehide, so nothing is lost).
 * Returns true when it started a reload.
 */
export function recoverFromStaleChunk(now = Date.now()): boolean {
  const last = Number(readSessionItem(KEY) ?? 0);
  if (Number.isFinite(last) && now - last < LOOP_GUARD_MS) return false;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return false;
  writeSessionItem(KEY, String(now));
  window.location.reload();
  return true;
}

export function installChunkRecovery(): void {
  window.addEventListener("vite:preloadError", (event) => {
    if (recoverFromStaleChunk()) event.preventDefault();
  });
}
