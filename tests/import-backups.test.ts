import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function setup() {
  vi.resetModules();
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  });
  const storage = await import("../src/storage.ts");
  const { STORAGE_KEY } = await import("../src/env.ts");
  // Saves told apart by when they were made.
  const saveAt = (day: number) => JSON.stringify(storage.emptySave(`2026-12-0${day}T00:00:00.000Z`));
  const createdAt = () => (JSON.parse(data.get(STORAGE_KEY) ?? "{}") as { createdAt?: string }).createdAt;
  return { storage, data, STORAGE_KEY, saveAt, createdAt };
}

describe("taking back imports", () => {
  it("goes back one import at a time, down to the device's own save", async () => {
    const { storage, data, STORAGE_KEY, saveAt, createdAt } = await setup();
    data.set(STORAGE_KEY, saveAt(1));
    expect(storage.replaceSave(saveAt(2)).error).toBeNull();
    expect(storage.replaceSave(saveAt(3)).error).toBeNull();
    expect(createdAt()).toBe("2026-12-03T00:00:00.000Z");
    expect(storage.undoImport().error).toBeNull();
    expect(createdAt()).toBe("2026-12-02T00:00:00.000Z");
    expect(storage.canUndoImport()).toBe(true);
    expect(storage.undoImport().error).toBeNull();
    expect(createdAt()).toBe("2026-12-01T00:00:00.000Z");
    expect(storage.canUndoImport()).toBe(false);
    expect(storage.undoImport().error).not.toBeNull();
  });

  it("keeps the save from before any import even after many imports", async () => {
    const { storage, data, STORAGE_KEY, saveAt, createdAt } = await setup();
    data.set(STORAGE_KEY, saveAt(1));
    for (let day = 2; day <= 7; day += 1) storage.replaceSave(saveAt(day));
    const seen: (string | undefined)[] = [];
    while (storage.canUndoImport()) {
      storage.undoImport();
      seen.push(createdAt());
    }
    expect(seen.length).toBe(storage.IMPORT_BACKUPS);
    expect(seen.at(-1)).toBe("2026-12-01T00:00:00.000Z");
  });

  it("reads the single save older builds kept", async () => {
    const { storage, data, STORAGE_KEY, saveAt, createdAt } = await setup();
    data.set(STORAGE_KEY, saveAt(2));
    data.set(storage.BEFORE_IMPORT_KEY, saveAt(1));
    expect(storage.canUndoImport()).toBe(true);
    expect(storage.undoImport().error).toBeNull();
    expect(createdAt()).toBe("2026-12-01T00:00:00.000Z");
  });
});

describe("when storage is full", () => {
  it("gives up the newer undo steps so the save is kept, but keeps the save from before any import", async () => {
    vi.resetModules();
    const data = new Map<string, string>();
    let limit = Infinity;
    const used = () => [...data.values()].reduce((sum, value) => sum + value.length, 0);
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => data.get(key) ?? null,
      setItem(key: string, value: string) {
        if (used() - (data.get(key)?.length ?? 0) + value.length > limit) throw new Error("QuotaExceededError");
        data.set(key, value);
      },
      removeItem: (key: string) => void data.delete(key),
    });
    const storage = await import("../src/storage.ts");
    const { STORAGE_KEY } = await import("../src/env.ts");
    const { saveKept } = await import("../src/save-health.ts");
    const saveAt = (day: number) => JSON.stringify(storage.emptySave(`2026-12-0${day}T00:00:00.000Z`));
    data.set(STORAGE_KEY, saveAt(1));
    storage.replaceSave(saveAt(2));
    storage.replaceSave(saveAt(3));
    // Room for the save and one backup, not three.
    limit = used() - saveAt(1).length + 40;
    const bigger = storage.loadSave();
    bigger.settings = { ...bigger.settings };
    storage.writeSave(bigger);
    expect(saveKept()).toBe(true);
    const backups = JSON.parse(data.get(storage.BEFORE_IMPORT_KEY) ?? "[]") as string[];
    expect(backups.length).toBe(1);
    expect((JSON.parse(backups[0]!) as { createdAt: string }).createdAt).toBe("2026-12-01T00:00:00.000Z");
  });
});
