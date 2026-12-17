import { describe, expect, it } from "vitest";
import catalogV3 from "../src/data/catalog-v3.json";
import catalogV4 from "../src/data/catalog-v4.json";
import { CATALOG, openLevelCount } from "../src/game/catalog.ts";
import { EXTRA_FROM } from "../src/game/chapters.ts";
import { migrateSave } from "../src/storage.ts";
import type { Difficulty } from "../src/game/types.ts";

const now = "2026-12-05T12:00:00.000Z";
const OLD = catalogV3 as { hash: string; difficulty: Difficulty }[];

function v3WithClears(difficulty: Difficulty, count: number, points: number) {
  const cleared: Record<string, { firstClearedAt: string }> = {};
  for (const meta of OLD.filter((item) => item.difficulty === difficulty).slice(0, count)) {
    cleared[meta.hash] = { firstClearedAt: now };
  }
  return {
    schemaVersion: 3,
    createdAt: now,
    updatedAt: now,
    progress: { cleared },
    wallet: { points, earnedLog: [] },
    avatars: { owned: ["hachiware"], selected: "hachiware" },
    accessories: { owned: ["glasses"], equipped: { face: "glasses" } },
    ratings: {},
    feedback: { installId: "keep", outbox: [] },
    settings: {},
    lastPuzzleId: null,
    games: {},
  };
}

function newClears(save: ReturnType<typeof migrateSave>, difficulty: Difficulty): number {
  const hashes = new Set(CATALOG.filter((meta) => meta.difficulty === difficulty).map((meta) => meta.hash));
  return Object.keys(save.progress.cleared).filter((hash) => hashes.has(hash)).length;
}

describe("50-pack migration", () => {
  it.each([
    { difficulty: "normal" as const, count: 0, floor: 10, granted: 0 },
    { difficulty: "normal" as const, count: 7, floor: 45, granted: 7 },
    { difficulty: "normal" as const, count: 60, floor: 50, granted: 50 },
    { difficulty: "hard" as const, count: 400, floor: 50, granted: 50 },
  ])("keeps points and opens at least the old range for $count $difficulty clears", ({ difficulty, count, floor, granted }) => {
    const save = migrateSave(v3WithClears(difficulty, count, 80), {}, CATALOG, now);
    expect(save.wallet.points).toBe(80);
    expect(save.accessories.owned).toEqual(["glasses"]);
    expect(save.progress.packConverted).toBe(true);
    expect(save.progress.packVersion).toBe(4);
    expect(save.progress.unlockFloor[difficulty]).toBe(floor);
    expect(newClears(save, difficulty)).toBe(granted);
    // The 番外 boards came after every old pack: no old clear counts for them.
    for (const meta of CATALOG.filter((item) => item.level >= EXTRA_FROM)) expect(save.progress.cleared[meta.hash]).toBeUndefined();
    expect(openLevelCount(50, granted, false, save.progress.unlockFloor[difficulty] ?? 0)).toBe(floor);
    const again = migrateSave(JSON.parse(JSON.stringify(save)), {}, CATALOG, now);
    expect(again.wallet.points).toBe(80);
    expect(newClears(again, difficulty)).toBe(granted);
    expect(again.progress.unlockFloor[difficulty]).toBe(floor);
  });

  it("carries clears from the previous 50 puzzles once and drops a changed game", () => {
    const previous = catalogV4 as { id: string; hash: string; difficulty: Difficulty }[];
    const cleared: Record<string, { firstClearedAt: string }> = {};
    for (const meta of previous.filter((item) => item.difficulty === "normal").slice(0, 12)) {
      cleared[meta.hash] = { firstClearedAt: now };
    }
    const save = migrateSave(
      {
        schemaVersion: 4,
        createdAt: now,
        updatedAt: now,
        progress: { cleared, packConverted: true, unlockFloor: { normal: 20 } },
        wallet: { points: 40, earnedLog: [] },
        avatars: { owned: ["hachiware"], selected: "hachiware" },
        accessories: { owned: ["glasses"], equipped: { face: "glasses" } },
        ratings: {},
        feedback: { installId: "keep", outbox: [] },
        settings: {},
        lastPuzzleId: "hard-6",
        games: { "hard-6": { puzzleId: "hard-6", user: ["empty"], updatedAt: now } },
      },
      {},
      CATALOG,
      now,
    );
    expect(save.wallet.points).toBe(40);
    expect(save.progress.packVersion).toBe(4);
    expect(save.progress.unlockFloor.normal).toBe(20);
    expect(newClears(save, "normal")).toBe(12);
    expect(save.games["hard-6"]).toBeUndefined();
    const again = migrateSave(JSON.parse(JSON.stringify(save)), {}, CATALOG, now);
    expect(newClears(again, "normal")).toBe(12);
    expect(again.wallet.points).toBe(40);
  });
});

describe("human-technique pack migration", () => {
  it("carries clears from the thoughtful pack once and drops a changed board", async () => {
    const thoughtful = (await import("../src/data/catalog-v5.json")).default as { id: string; hash: string; difficulty: Difficulty }[];
    const cleared: Record<string, { firstClearedAt: string }> = {};
    for (const meta of thoughtful.filter((item) => item.difficulty === "hard").slice(0, 23)) cleared[meta.hash] = { firstClearedAt: now };
    const changed = thoughtful.find((meta) => meta.id === "hard-20")!;
    const board = CATALOG.find((meta) => meta.id === "hard-20")!;
    const save = migrateSave(
      {
        schemaVersion: 4,
        createdAt: now,
        updatedAt: now,
        progress: { cleared, packConverted: true, packVersion: 2, unlockFloor: { hard: 30 } },
        wallet: { points: 300, earnedLog: [] },
        avatars: { owned: ["hachiware"], selected: "hachiware" },
        accessories: { owned: [], equipped: {} },
        ratings: {},
        feedback: { installId: "keep", outbox: [] },
        settings: {},
        lastPuzzleId: "hard-20",
        games: { "hard-20": { puzzleId: "hard-20", user: ["empty"], updatedAt: now } },
      },
      {},
      CATALOG,
      now,
    );
    expect(save.progress.packVersion).toBe(4);
    expect(save.wallet.points).toBe(300);
    expect(newClears(save, "hard")).toBe(23);
    expect(save.progress.unlockFloor.hard).toBe(30);
    expect(save.games["hard-20"] === undefined).toBe(changed.hash !== board.hash);
    const again = migrateSave(JSON.parse(JSON.stringify(save)), {}, CATALOG, now);
    expect(newClears(again, "hard")).toBe(23);
  });
});
