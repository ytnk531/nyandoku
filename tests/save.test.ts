import { readFileSync } from "node:fs";
import type { Puzzle } from "../src/game/types.ts";
import { describe, expect, it } from "vitest";
import { OVERFLOW, placeAccessory } from "../src/game/placement.ts";
import { CATALOG } from "../src/game/catalog.ts";
import { awardFor, UNKNOWN_MISTAKES } from "../src/game/points.ts";
import { bestTime, buyAccessory, buyAvatar, isCleared, migrateSave, planLoad, recordClear, recordRating, SCHEMA_VERSION, type SaveFile } from "../src/storage.ts";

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
    expect(save.wallet.points).toBe(awardFor(meta!, UNKNOWN_MISTAKES) + 10);
    expect(save.wallet.earnedLog).toHaveLength(2);
    expect(save.avatars).toEqual({ owned: ["hachiware"], selected: "hachiware" });
    expect(save.settings.sound).toBe(false);
    expect((save as SaveFile & { favoriteToy?: string }).favoriteToy).toBe("bell");
  });

  it("reads the best time only from the save's own clear, and keeps the faster one on a replay", () => {
    const save = migrateSave({ version: 2, settings: {}, lastPuzzleId: null, games: {}, cleared: {} }, {}, CATALOG, now);
    expect(bestTime(save, "normal-1")).toBeNull();
    recordClear(save, "normal-1", 9000, 0, 0, now);
    expect(bestTime(save, "normal-1")).toBe(9000);
    recordClear(save, "normal-1", 12000, 0, 0, now);
    expect(bestTime(save, "normal-1")).toBe(9000);
    recordClear(save, "normal-1", 7000, 0, 0, now);
    expect(bestTime(save, "normal-1")).toBe(7000);
    // A broken value in a hand-edited save is treated as no best, not shown as a time.
    const meta = CATALOG.find((item) => item.id === "normal-1")!;
    save.progress.cleared[meta.hash]!.bestMs = -5;
    expect(bestTime(save, "normal-1")).toBeNull();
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
    expect(save.wallet.points).toBe(awardFor(first, UNKNOWN_MISTAKES));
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
    expect(plan.corrupt).toBe(true);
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
    expect(recordClear(save, meta.id, 1500, 0, 0, now)).toBe(awardFor(meta, 0));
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
  // Keeping it inside the sprite squeezed the hat to three quarters. It may rise into the room every cat container leaves.
  it("lets the straw hat rise above the ears, within the room around the sprite", () => {
    const box = placeAccessory("straw-hat", "hachiware", "normal");
    const room = OVERFLOW * 100;
    expect(box).toBeTruthy();
    expect(box!.y).toBeLessThan(0);
    expect(box!.y).toBeGreaterThanOrEqual(-room - 0.01);
    expect(box!.y + box!.h).toBeLessThanOrEqual(100.01);
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.w).toBeLessThanOrEqual(100.01);
  });
});

describe("boards of replaced puzzles", () => {
  it("drop an unfinished board saved on the puzzle a level had before, and keep one saved on the current puzzle", async () => {
    const { emptySave, recordFor, stablePuzzleId } = await import("../src/storage.ts");
    const pack = JSON.parse(readFileSync(new URL("../src/data/puzzles-ultra.json", import.meta.url), "utf8")) as Puzzle[];
    const puzzle = pack.find((item) => item.level === 1)!;
    const board = { puzzleId: puzzle.id, user: Array(puzzle.size * puzzle.size).fill("mark"), history: [], elapsedMs: 5, timerActive: false, hintsUsed: 0 };
    const save = emptySave();
    save.games[puzzle.id] = { ...board, user: [...board.user] } as never;
    expect(recordFor(save, puzzle).user.every((cell) => cell === "empty")).toBe(true);
    save.games[puzzle.id] = { ...board, user: [...board.user], hash: stablePuzzleId(puzzle.id) } as never;
    expect(recordFor(save, puzzle).user.every((cell) => cell === "mark")).toBe(true);
  });

  it("count a clear of the old ultra 1–5 as a clear of the new ones", async () => {
    const { emptySave, stablePuzzleId } = await import("../src/storage.ts");
    const aliases = JSON.parse(readFileSync(new URL("../src/data/puzzle-aliases.json", import.meta.url), "utf8")) as Record<string, string>;
    for (let level = 1; level <= 5; level += 1) {
      const stable = stablePuzzleId(`ultra-${level}`);
      const old = Object.keys(aliases).find((key) => aliases[key] === stable);
      expect(old, `ultra-${level}`).toBeTruthy();
      const save = emptySave();
      save.progress.cleared[old!] = { firstClearedAt: "2026-12-01T00:00:00.000Z" };
      expect(isCleared(save, `ultra-${level}`)).toBe(true);
    }
  });
});

describe("isCleared with replaced boards", () => {
  it("finds a clear of any of several boards that one board replaced, and nothing else", async () => {
    const { emptySave, stablePuzzleId } = await import("../src/storage.ts");
    const id = CATALOG[0]!.id;
    const aliases = { "old-a": stablePuzzleId(id), "old-b": stablePuzzleId(id), "old-c": "some-other-board" };
    const save = emptySave();
    expect(isCleared(save, id, CATALOG, aliases)).toBe(false);
    save.progress.cleared["old-c"] = { firstClearedAt: "2026-12-01T00:00:00.000Z" };
    expect(isCleared(save, id, CATALOG, aliases)).toBe(false);
    save.progress.cleared["old-b"] = { firstClearedAt: "2026-12-01T00:00:00.000Z" };
    expect(isCleared(save, id, CATALOG, aliases)).toBe(true);
  });
});

describe("pruneFinishedHistory", () => {
  it("drops undo steps of cleared boards but keeps the boards, the clears and the open board's undo", async () => {
    const { CATALOG } = await import("../src/game/catalog.ts");
    const { emptySave, pruneFinishedHistory, stablePuzzleId } = await import("../src/storage.ts");
    const save = emptySave("2026-12-06T00:00:00.000Z");
    const [done, open, current] = CATALOG.slice(0, 3).map((meta) => meta.id) as [string, string, string];
    save.progress.cleared[stablePuzzleId(done)] = { firstClearedAt: "2026-12-06T00:00:00.000Z" } as never;
    save.progress.cleared[stablePuzzleId(current)] = { firstClearedAt: "2026-12-06T00:00:00.000Z" } as never;
    const step = [[{ index: 0, prev: "empty", next: "mark" }]] as never;
    for (const id of [done, open, current]) {
      save.games[id] = { puzzleId: id, user: ["cat"], history: step, elapsedMs: 1, timerActive: false, hintsUsed: 0, mistakes: 0 } as never;
    }
    pruneFinishedHistory(save, current);
    expect(save.games[done]!.history).toEqual([]);
    expect(save.games[done]!.user).toEqual(["cat"]);
    expect(save.games[open]!.history).toHaveLength(1);
    expect(save.games[current]!.history).toHaveLength(1);
    expect(Object.keys(save.progress.cleared)).toHaveLength(2);
  });
});
