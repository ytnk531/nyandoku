import { describe, expect, it } from "vitest";
import { placeAccessory } from "../src/game/placement.ts";
import { CATALOG } from "../src/game/catalog.ts";
import { awardFor } from "../src/game/points.ts";
import { buyAccessory, buyAvatar, isCleared, migrateSave, planLoad, recordClear, recordRating, SCHEMA_VERSION, type SaveFile } from "../src/storage.ts";

const now = "2026-12-05T03:00:00.000Z";
const keys = { current: "nyandoku-save-v3", legacy: "nyandoku-save-v2" };

describe("save", () => {
  it("turns a version-2 clear into a stable id and retroactive points", () => {
    const meta = CATALOG.find((item) => item.id === "normal-1");
    expect(meta).toBeTruthy();
    const save = migrateSave(
      {
        version: 2,
        settings: { sound: false },
        lastPuzzleId: "normal-1",
        games: {},
        cleared: { "normal-1": { elapsedMs: 4200, hintsUsed: 1 }, "missing-puzzle": { elapsedMs: 50, hintsUsed: 0 } },
        favoriteToy: "bell",
      },
      {},
      CATALOG,
      now,
    );
    expect(save.schemaVersion).toBe(SCHEMA_VERSION);
    expect(save.progress.cleared[meta!.hash]?.bestMs).toBe(4200);
    expect(save.progress.cleared["missing-puzzle"]?.bestMs).toBe(50);
    expect(save.wallet.points).toBe(awardFor(meta!, false) + 10);
    expect(save.wallet.earnedLog).toHaveLength(2);
    expect(save.avatars).toEqual({ owned: ["hachiware"], selected: "hachiware" });
    expect(save.settings.sound).toBe(false);
    expect((save as SaveFile & { favoriteToy?: string }).favoriteToy).toBe("bell");
  });

  it("keeps the clear on the same puzzle after the level numbers swap", () => {
    const first = CATALOG.find((item) => item.id === "normal-1")!;
    const second = CATALOG.find((item) => item.id === "normal-2")!;
    const swapped = CATALOG.map((meta) => {
      if (meta.id === first.id) return { ...meta, level: second.level };
      if (meta.id === second.id) return { ...meta, level: first.level };
      return meta;
    });
    const save = migrateSave({ version: 2, cleared: { "normal-1": { elapsedMs: 1000, hintsUsed: 0 } }, games: {} }, {}, CATALOG, now);
    expect(isCleared(save, "normal-1", swapped)).toBe(true);
    const nowFirst = swapped.find((meta) => meta.difficulty === "normal" && meta.level === 1)!;
    expect(nowFirst.id).toBe("normal-2");
    expect(isCleared(save, nowFirst.id, swapped)).toBe(false);
    expect(recordClear(save, "normal-1", 800, 0, 0, now, swapped)).toBe(0);
    expect(save.wallet.points).toBe(awardFor(first, false));
  });

  it("keeps a newer save read-only and does not write over it", () => {
    const raw = JSON.stringify({
      schemaVersion: 9,
      createdAt: now,
      updatedAt: now,
      futureToy: { kind: "cape" },
      wallet: { points: 4, earnedLog: [] },
      avatars: { owned: ["hachiware", "cape-cat"], selected: "cape-cat" },
      accessories: { owned: ["future-cape"], equipped: { tail: "future-cape" } },
      ratings: {},
      feedback: { installId: "install-1", outbox: [] },
      progress: { cleared: {} },
      settings: {},
      lastPuzzleId: null,
      games: {},
    });
    const plan = planLoad({ current: raw, legacy: null }, keys, now);
    expect(plan.readOnly).toBe(true);
    expect(plan.writes).toEqual([]);
    expect((plan.save as SaveFile & { futureToy: { kind: string } }).futureToy.kind).toBe("cape");
    expect(plan.save.avatars.selected).toBe("cape-cat");
    expect((plan.save.accessories.equipped as Record<string, string | undefined>).tail).toBe("future-cape");
    expect(plan.save.accessories.owned).toContain("future-cape");
  });

  it("parks a corrupt payload and starts fresh without deleting the backup slot", () => {
    const plan = planLoad({ current: "{", legacy: null }, keys, now);
    expect(plan.save.wallet.points).toBe(0);
    expect(plan.writes.map((write) => write.key)).toContain(`${keys.current}-corrupt-2026-12-05T03-00-00-000Z`);
    expect(plan.writes.find((write) => write.key.startsWith(`${keys.current}-corrupt-`))?.value).toBe("{");
    expect(JSON.parse(plan.writes.find((write) => write.key === keys.current)?.value ?? "{}").schemaVersion).toBe(4);
  });

  it("writes the new key and leaves the version-2 key untouched", () => {
    const legacy = JSON.stringify({ version: 2, cleared: { "normal-1": { elapsedMs: 10, hintsUsed: 0 } }, games: {} });
    const plan = planLoad({ current: null, legacy }, keys, now);
    expect(plan.writes.some((write) => write.key === keys.legacy)).toBe(false);
    expect(plan.writes.some((write) => write.key === keys.current)).toBe(true);
    expect(plan.save.wallet.points).toBeGreaterThan(0);
  });

  it("awards a first clear once, and a rating does not add points", () => {
    const save = migrateSave({ version: 2, cleared: {}, games: {} }, {}, CATALOG, now);
    const meta = CATALOG.find((item) => item.id === "normal-1")!;
    expect(recordClear(save, meta.id, 1500, 0, 0, now)).toBe(awardFor(meta, true));
    const after = save.wallet.points;
    expect(recordClear(save, meta.id, 900, 0, 1, now)).toBe(0);
    recordRating(save, meta.id, { rating: "good", reasons: ["spark"], text: "楽しい", solveMs: 1500, mistakes: 0 }, now);
    expect(save.wallet.points).toBe(after);
    expect(save.ratings[meta.hash]?.reasons).toEqual(["spark"]);
    expect(save.feedback.outbox).toHaveLength(1);
    expect(buyAvatar(save, "chatora")).toBe(false);
    save.wallet.points = 80;
    expect(buyAvatar(save, "chatora")).toBe(true);
    expect(save.wallet.points).toBe(0);
    expect(buyAccessory(save, "collar-red-bell")).toBe(false);
  });
});

describe("accessory box", () => {
  it("keeps the straw hat inside the sprite", () => {
    const box = placeAccessory("straw-hat", "hachiware", "normal");
    expect(box).toBeTruthy();
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.y + box!.h).toBeLessThanOrEqual(100.01);
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.w).toBeLessThanOrEqual(100.01);
  });
});
