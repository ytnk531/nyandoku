import { afterEach, describe, expect, it, vi } from "vitest";
import { readItem, writeItem } from "../src/local-store.ts";
import { emptySave, saveNeedsLegacyPacks } from "../src/storage.ts";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("saveNeedsLegacyPacks", () => {
  it("skips the old catalogs for new players and current saves", () => {
    expect(saveNeedsLegacyPacks(null)).toBe(false);
    expect(saveNeedsLegacyPacks("{broken")).toBe(false);
    const save = emptySave();
    save.progress.packConverted = true;
    save.progress.packVersion = 3;
    expect(saveNeedsLegacyPacks(JSON.stringify(save))).toBe(false);
  });

  it("asks for them when a save predates the current pack", () => {
    const save = emptySave();
    save.progress.packConverted = true;
    save.progress.packVersion = 2;
    expect(saveNeedsLegacyPacks(JSON.stringify(save))).toBe(true);
    expect(saveNeedsLegacyPacks(JSON.stringify({ schemaVersion: 3, progress: { cleared: {} } }))).toBe(true);
    expect(saveNeedsLegacyPacks(JSON.stringify({ version: 2, cleared: {} }))).toBe(true);
  });
});

describe("local store", () => {
  it("keeps working when the browser blocks site data", () => {
    vi.stubGlobal("localStorage", undefined);
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get() {
        throw new Error("SecurityError");
      },
    });
    expect(readItem("blocked")).toBeNull();
    expect(writeItem("blocked", "1")).toBe(false);
    expect(readItem("blocked")).toBe("1");
    Reflect.deleteProperty(globalThis, "localStorage");
  });

  it("serves the in-memory value after a failed write, then the stored one once a write succeeds", () => {
    const data = new Map<string, string>();
    let full = true;
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => data.get(key) ?? null,
      setItem(key: string, value: string) {
        if (full) throw new Error("QuotaExceededError");
        data.set(key, value);
      },
    });
    expect(writeItem("k", "a")).toBe(false);
    expect(readItem("k")).toBe("a");
    full = false;
    expect(writeItem("k", "b")).toBe(true);
    data.set("k", "c");
    expect(readItem("k")).toBe("c");
  });
});
