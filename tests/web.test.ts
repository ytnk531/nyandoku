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

describe("save when storage is full", () => {
  function budgetStorage(limit: number) {
    const data = new Map<string, string>();
    const used = () => [...data.values()].reduce((sum, value) => sum + value.length, 0);
    return {
      data,
      storage: {
        getItem: (key: string) => data.get(key) ?? null,
        setItem(key: string, value: string) {
          if (used() - (data.get(key)?.length ?? 0) + value.length > limit) throw new Error("QuotaExceededError");
          data.set(key, value);
        },
        removeItem: (key: string) => void data.delete(key),
      },
    };
  }

  it("lets the play log give up room so the save is kept", async () => {
    vi.resetModules();
    const { storage, data } = budgetStorage(6000);
    vi.stubGlobal("localStorage", storage);
    const { PLAYLOG_KEY } = await import("../src/playlog.ts");
    const attempts = Array.from({ length: 40 }, (_, i) => ({ puzzleId: `p${i}`, stableId: `p${i}`, difficulty: "easy", level: 1, size: 5, startedAt: "", t0: 0, events: [[0, "o"]], pad: "x".repeat(100) }));
    data.set(PLAYLOG_KEY, JSON.stringify({ schema: 1, attempts }));
    const { emptySave, writeSave } = await import("../src/storage.ts");
    const { saveKept } = await import("../src/save-health.ts");
    const { STORAGE_KEY } = await import("../src/env.ts");
    writeSave(emptySave());
    expect(data.has(STORAGE_KEY)).toBe(true);
    expect(saveKept()).toBe(true);
    expect((JSON.parse(data.get(PLAYLOG_KEY) ?? '{"attempts":[]}') as { attempts: unknown[] }).attempts.length).toBeLessThan(40);
  });

  it("reports when even an empty play log leaves no room", async () => {
    vi.resetModules();
    const { storage, data } = budgetStorage(10);
    vi.stubGlobal("localStorage", storage);
    const { emptySave, writeSave } = await import("../src/storage.ts");
    const { saveKept } = await import("../src/save-health.ts");
    const { STORAGE_KEY } = await import("../src/env.ts");
    writeSave(emptySave());
    expect(data.has(STORAGE_KEY)).toBe(false);
    expect(saveKept()).toBe(false);
  });
});

describe("mayEvictUnusedData", () => {
  const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
  const IPAD_DESKTOP = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
  const MAC_CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
  const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

  it("warns in Safari and on iPhone or iPad, but not once added to the home screen", async () => {
    const { mayEvictUnusedData } = await import("../src/storage-risk.ts");
    expect(mayEvictUnusedData({ userAgent: IPHONE, maxTouchPoints: 5, standalone: false })).toBe(true);
    expect(mayEvictUnusedData({ userAgent: IPAD_DESKTOP, maxTouchPoints: 5, standalone: false })).toBe(true);
    expect(mayEvictUnusedData({ userAgent: IPAD_DESKTOP, maxTouchPoints: 0, standalone: false })).toBe(true);
    expect(mayEvictUnusedData({ userAgent: IPHONE, maxTouchPoints: 5, standalone: true })).toBe(false);
  });

  it("stays quiet in Chrome on a Mac and on Android", async () => {
    const { mayEvictUnusedData } = await import("../src/storage-risk.ts");
    expect(mayEvictUnusedData({ userAgent: MAC_CHROME, maxTouchPoints: 0, standalone: false })).toBe(false);
    expect(mayEvictUnusedData({ userAgent: ANDROID, maxTouchPoints: 5, standalone: false })).toBe(false);
  });
});
