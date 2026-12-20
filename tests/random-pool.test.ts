import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canonicalKey } from "../src/game/canonical.ts";
import { traceHuman } from "../src/game/human.ts";
import {
  decodePoolBoard,
  drawRandom,
  effectiveDay,
  encodePoolBoard,
  parseRandomId,
  RANDOM_PER_DAY,
  RANDOM_TIERS,
  randomId,
  randomLeft,
  randomPuzzle,
  type RandomPool,
} from "../src/game/random-pool.ts";
import { evaluateBoard, solutionIndexes } from "../src/game/rules.ts";
import { countSolutions } from "../src/game/solver.ts";
import type { Puzzle } from "../src/game/types.ts";
import { mergeSaves } from "../src/merge-saves.ts";
import { drawRandomBoard, emptySave, recordRandomClear } from "../src/storage.ts";

const pool = JSON.parse(readFileSync(new URL("../src/data/random-pool.json", import.meta.url), "utf8")) as RandomPool;
const ladder = ["normal", "hard", "ultra"].flatMap((name) => JSON.parse(readFileSync(new URL(`../src/data/puzzles-${name}.json`, import.meta.url), "utf8")) as Puzzle[]);
const sizes = { attack: 3, pair: 3, group: 3 };
const fixedPool: RandomPool = {
  attack: pool.attack.length > 0 ? pool.attack : [],
  pair: pool.pair,
  group: pool.group,
};

describe("ランダムの問題の山", () => {
  it("has boards, each with one answer that a person can reach without guessing", () => {
    expect(pool.pair.length).toBeGreaterThan(0);
    const ladderKeys = new Set(ladder.map((puzzle) => canonicalKey(puzzle)));
    const keys = new Set<string>();
    for (const tier of RANDOM_TIERS) {
      for (const code of pool[tier]) {
        const board = decodePoolBoard(code);
        expect(encodePoolBoard(board)).toBe(code);
        expect(countSolutions(board.size, board.regions, board.givens, 2).count).toBe(1);
        const puzzle: Puzzle = { id: "x", difficulty: "hard", level: 0, ...board };
        expect(traceHuman(puzzle, { trials: false }).solved).toBe(true);
        const key = canonicalKey(board);
        // Never a ladder level, never twice.
        expect(ladderKeys.has(key)).toBe(false);
        expect(keys.has(key)).toBe(false);
        keys.add(key);
      }
    }
  });

  it("turns and recolours a board into a valid one, the same for the same id", () => {
    const draw = { tier: "pair" as const, board: 0, turn: 3, colors: 12345 };
    const puzzle = randomPuzzle(draw, fixedPool)!;
    expect(puzzle.id).toBe(randomId(draw));
    expect(parseRandomId(puzzle.id)).toEqual(draw);
    expect(evaluateBoard(puzzle, solutionIndexes(puzzle)).solved).toBe(true);
    expect(countSolutions(puzzle.size, puzzle.regions, puzzle.givens, 2).count).toBe(1);
    expect(randomPuzzle(draw, fixedPool)).toEqual(puzzle);
    expect(randomPuzzle({ ...draw, board: 99999 }, fixedPool)).toBeNull();
  });

  it("reads only ids it made", () => {
    expect(parseRandomId("random-pair-1-2-3")).toEqual({ tier: "pair", board: 1, turn: 2, colors: 3 });
    // The old in-app generator's ids (random-hard-<seed>) are not pool draws.
    expect(parseRandomId("random-hard-12345")).toBeNull();
    expect(parseRandomId("random-pair-1-8-3")).toBeNull();
  });

  it("gives every board once before any comes back", () => {
    const given: string[] = [];
    let n = 0;
    const next = () => ((n = (n * 7 + 3) % 101), n / 101);
    for (let i = 0; i < sizes.pair; i += 1) given.push(randomId(drawRandom("pair", sizes.pair, given, next)!));
    expect(new Set(given.map((id) => parseRandomId(id)!.board)).size).toBe(sizes.pair);
    // All given: the one given longest ago comes back.
    expect(drawRandom("pair", sizes.pair, given, next)!.board).toBe(parseRandomId(given[0]!)!.board);
  });
});

describe("1日10問", () => {
  const day = (d: number, h = 12) => new Date(2026, 11, d, h);

  it("stops at 10 a day and opens again the next day", () => {
    const save = emptySave();
    for (let i = 0; i < RANDOM_PER_DAY; i += 1) expect(drawRandomBoard(save, "pair", pool.pair.length, day(17))).not.toBeNull();
    expect(drawRandomBoard(save, "pair", pool.pair.length, day(17, 23))).toBeNull();
    expect(drawRandomBoard(save, "attack", 5, day(17, 23))).toBeNull();
    expect(drawRandomBoard(save, "pair", pool.pair.length, day(18, 0))).not.toBeNull();
  });

  it("does not give a day back when the clock is turned back", () => {
    const save = emptySave();
    for (let i = 0; i < RANDOM_PER_DAY; i += 1) drawRandomBoard(save, "pair", pool.pair.length, day(20));
    expect(effectiveDay(save.random, day(19))).toBe("2026-12-20");
    expect(drawRandomBoard(save, "pair", pool.pair.length, day(19))).toBeNull();
    expect(randomLeft(save.random, effectiveDay(save.random, day(19)))).toBe(0);
  });

  it("pays a board once, also after two devices merge", () => {
    const save = emptySave("2026-12-17T00:00:00.000Z");
    const id = drawRandomBoard(save, "pair", pool.pair.length, day(17))!;
    const other = structuredClone(save);
    expect(recordRandomClear(save, id, 60_000, 3, "2026-12-17T03:00:00.000Z")).toBe(10);
    expect(recordRandomClear(save, id, 50_000, 0, "2026-12-17T04:00:00.000Z")).toBe(0);
    expect(recordRandomClear(other, id, 70_000, 3, "2026-12-17T05:00:00.000Z")).toBe(10);
    const merged = mergeSaves(save, other, "2026-12-17T06:00:00.000Z");
    expect(merged.wallet.earnedLog.filter((entry) => entry.puzzleId === id)).toHaveLength(1);
    expect(merged.wallet.points).toBe(10);
    expect(merged.random[id]?.clearedAt).toBe("2026-12-17T03:00:00.000Z");
    // Clearing a board the save never drew pays nothing.
    expect(recordRandomClear(merged, "random-pair-0-0-1", 1000, 0)).toBe(0);
  });

  it("keeps draws of both devices when they merge", () => {
    const a = emptySave("2026-12-17T00:00:00.000Z");
    const b = structuredClone(a);
    for (let i = 0; i < 6; i += 1) drawRandomBoard(a, "pair", pool.pair.length, day(17, 9));
    for (let i = 0; i < 6; i += 1) drawRandomBoard(b, "pair", pool.pair.length, day(17, 10));
    const merged = mergeSaves(a, b);
    expect(Object.keys(merged.random).length).toBeGreaterThanOrEqual(11);
    expect(drawRandomBoard(merged, "pair", pool.pair.length, day(17, 11))).toBeNull();
  });
});

describe("ランダムの保存の大きさ", () => {
  it("drops boards of draws the list no longer shows", () => {
    const save = emptySave();
    const first = drawRandomBoard(save, "pair", pool.pair.length, new Date(2026, 11, 1, 9))!;
    save.games[first] = { puzzleId: first, user: [], history: [], elapsedMs: 0, timerActive: false, hintsUsed: 0, mistakes: 0, lives: 3 } as never;
    save.random[first]!.clearedAt = "2026-12-01T10:00:00.000Z";
    drawRandomBoard(save, "pair", pool.pair.length, new Date(2026, 11, 2, 9));
    expect(save.games[first]).toBeUndefined();
    // The draw is remembered, so the board is not given again soon.
    expect(save.random[first]).toBeDefined();
  });
});
