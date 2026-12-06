import { afterEach, describe, expect, it, vi } from "vitest";
import { mirrorSave, readMirror } from "../src/persist.ts";
import { safeSetItem, writeSave, type SaveFile } from "../src/storage.ts";

type Handler = (() => void) | null;

/** Just enough of IndexedDB to see whether connections are closed again. */
function fakeIndexedDB() {
  const data = new Map<string, unknown>();
  const state = { opened: 0, closed: 0 };
  const later = (fn: () => void) => setTimeout(fn, 0);

  function transaction() {
    const tx = { oncomplete: null as Handler, onerror: null as Handler, onabort: null as Handler };
    const store = {
      put(value: unknown, key: string) {
        data.set(key, value);
        later(() => tx.oncomplete?.());
      },
      get(key: string) {
        const request = { result: undefined as unknown, onsuccess: null as Handler, onerror: null as Handler };
        later(() => {
          request.result = data.get(key);
          request.onsuccess?.();
          later(() => tx.oncomplete?.());
        });
        return request;
      },
    };
    return Object.assign(tx, { objectStore: () => store });
  }

  const api = {
    open() {
      state.opened += 1;
      const db = {
        objectStoreNames: { contains: () => true },
        createObjectStore: () => undefined,
        transaction,
        close: () => {
          state.closed += 1;
        },
      };
      const request = {
        result: db,
        onupgradeneeded: null as Handler,
        onsuccess: null as Handler,
        onerror: null as Handler,
        onblocked: null as Handler,
      };
      later(() => request.onsuccess?.());
      return request;
    },
  };
  return { api, state, data };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 10));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("save mirror", () => {
  it("closes the database after each write and read", async () => {
    const fake = fakeIndexedDB();
    vi.stubGlobal("indexedDB", fake.api);
    mirrorSave('{"a":1}');
    mirrorSave('{"a":2}');
    await flush();
    expect(await readMirror()).toBe('{"a":2}');
    await flush();
    expect(fake.state.opened).toBe(3);
    expect(fake.state.closed).toBe(3);
  });

  it("reads nothing when IndexedDB is missing or refuses to open", async () => {
    expect(await readMirror()).toBeNull();
    vi.stubGlobal("indexedDB", {
      open() {
        throw new Error("SecurityError");
      },
    });
    expect(() => mirrorSave("{}")).not.toThrow();
    expect(await readMirror()).toBeNull();
  });
});

describe("local save", () => {
  it("does not throw when localStorage is full", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem() {
        throw new Error("QuotaExceededError");
      },
    });
    expect(safeSetItem("k", "v")).toBe(false);
    expect(() => writeSave({ updatedAt: "" } as unknown as SaveFile)).not.toThrow();
  });
});

describe("askPersist", () => {
  it("asks only while the data is not kept yet, and never throws", async () => {
    const { askPersist } = await import("../src/persist.ts");
    let asked = 0;
    await askPersist({ persisted: async () => true, persist: async () => (asked += 1) > 0 });
    expect(asked).toBe(0);
    await askPersist({ persisted: async () => false, persist: async () => (asked += 1) > 0 });
    expect(asked).toBe(1);
    await askPersist({ persisted: async () => false, persist: async () => Promise.reject(new Error("no")) });
    await askPersist(undefined);
  });
});
