import { useSyncExternalStore } from "react";
import { hasStorage } from "./local-store.ts";

/**
 * Whether the last save reached the browser's storage. When it did not
 * (site data blocked, or storage full even after the play log made room),
 * progress lives only in this tab, and the player should hear about it while
 * they can still write the save out.
 */
let kept = hasStorage();
const listeners = new Set<() => void>();

export function setSaveKept(value: boolean): void {
  if (value === kept) return;
  kept = value;
  for (const listener of listeners) listener();
}

export function saveKept(): boolean {
  return kept;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSaveKept(): boolean {
  return useSyncExternalStore(subscribe, saveKept, () => true);
}
