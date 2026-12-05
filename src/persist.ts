import { STORAGE_PREFIX } from "./env.ts";

const STORE = "save";

function databaseName(): string {
  return `${STORAGE_PREFIX}-mirror`;
}

/**
 * Opens the mirror database and hands the connection to `work`. The connection
 * is closed once `work` says it is done, so frequent saves do not pile up open
 * connections. Any failure (private mode, blocked, quota) calls `fail` once.
 */
function withDatabase(work: (db: IDBDatabase, done: () => void) => void, fail: () => void): void {
  if (typeof indexedDB === "undefined") {
    fail();
    return;
  }
  let request: IDBOpenDBRequest;
  try {
    request = indexedDB.open(databaseName(), 1);
  } catch {
    fail();
    return;
  }
  request.onupgradeneeded = () => {
    const db = request.result;
    if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
  };
  request.onerror = () => fail();
  request.onblocked = () => fail();
  request.onsuccess = () => {
    const db = request.result;
    let closed = false;
    const done = () => {
      if (closed) return;
      closed = true;
      db.close();
    };
    try {
      work(db, done);
    } catch {
      done();
      fail();
    }
  };
}

/** A second copy of the save. The service worker never reads or writes this. */
export function mirrorSave(json: string): void {
  withDatabase(
    (db, done) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.oncomplete = done;
      tx.onerror = done;
      tx.onabort = done;
      tx.objectStore(STORE).put(json, "current");
    },
    () => {},
  );
}

export function readMirror(): Promise<string | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: string | null) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    withDatabase(
      (db, done) => {
        const tx = db.transaction(STORE, "readonly");
        tx.oncomplete = done;
        tx.onabort = () => {
          done();
          finish(null);
        };
        const get = tx.objectStore(STORE).get("current");
        get.onerror = () => {
          done();
          finish(null);
        };
        get.onsuccess = () => finish(typeof get.result === "string" ? get.result : null);
      },
      () => finish(null),
    );
  });
}

export function askPersist(): void {
  if (typeof navigator === "undefined") return;
  void navigator.storage?.persist?.();
}
