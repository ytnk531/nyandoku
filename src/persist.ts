import { STORAGE_PREFIX } from "./env.ts";

const STORE = "save";

function databaseName(): string {
  return `${STORAGE_PREFIX}-mirror`;
}

/** A second copy of the save. The service worker never reads or writes this. */
export function mirrorSave(json: string): void {
  if (typeof indexedDB === "undefined") return;
  const request = indexedDB.open(databaseName(), 1);
  request.onupgradeneeded = () => {
    const db = request.result;
    if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
  };
  request.onsuccess = () => {
    const tx = request.result.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(json, "current");
  };
}

export function readMirror(): Promise<string | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const request = indexedDB.open(databaseName(), 1);
    request.onerror = () => resolve(null);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => {
      const tx = request.result.transaction(STORE, "readonly");
      const get = tx.objectStore(STORE).get("current");
      get.onerror = () => resolve(null);
      get.onsuccess = () => resolve(typeof get.result === "string" ? get.result : null);
    };
  });
}

export function askPersist(): void {
  if (typeof navigator === "undefined") return;
  void navigator.storage?.persist?.();
}
