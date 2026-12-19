import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canonicalKey, shortHash } from "../src/game/canonical.ts";
import { CATALOG, LEGACY_MAP, unlockedCount } from "../src/game/catalog.ts";
import { EXTRA_FROM } from "../src/game/chapters.ts";
import { nextGuidance, tracePuzzle } from "../src/game/deduce.ts";
import { attemptPuzzle, generateUnique, regionsAreConnected, singletonCount, SPECS } from "../src/game/generate.ts";
import { QUOTAS, quotaTotal } from "../src/game/quotas.ts";
import { ratePuzzle } from "../src/game/rate.ts";
import { conflictStatus, describeReport, evaluateBoard, formatTime, placedCats, solutionIndexes } from "../src/game/rules.ts";
import { adjacentPaintGap, paintFor, REGION_PALETTE } from "../src/game/palette.ts";
import { polishPuzzle } from "../src/game/polish.ts";
import { mulberry32 } from "../src/game/rng.ts";
import { searchPuzzles } from "../src/game/search.ts";
import { countSolutions } from "../src/game/solver.ts";
import type { Puzzle } from "../src/game/types.ts";
import { migrateSave } from "../src/storage.ts";

const sample: Puzzle = {
  id: "sample",
  difficulty: "normal",
  level: 1,
  size: 4,
  regions: [
    0, 0, 1, 1,
    0, 2, 1, 1,
    2, 2, 3, 1,
    2, 3, 3, 3,
  ],
  givens: [1],
  solution: [1, 3, 0, 2],
};

describe("rules", () => {
  it("accepts the sample solution and rejects diagonal contact", () => {
    const cats = [1, 7, 8, 14];
    expect(evaluateBoard(sample, cats).solved).toBe(true);
    const diagonal = evaluateBoard(sample, [1, 4]);
    expect(diagonal.solved).toBe(false);
    expect(diagonal.conflictCells.sort((a, b) => a - b)).toEqual([1, 4]);
    expect(describeReport(sample, diagonal).some((line) => line.includes("ふれ"))).toBe(true);
  });

  it("names one broken rule, and says nothing once the cats fit", () => {
    expect(conflictStatus(evaluateBoard(sample, [1]))).toBeNull();
    expect(conflictStatus(evaluateBoard(sample, [1, 9]))).toBe("同じ列に2匹います");
    expect(conflictStatus(evaluateBoard(sample, [1, 9, 13]))).toBe("同じ列に3匹います");
    expect(conflictStatus(evaluateBoard(sample, [0, 2]))).toBe("同じ行に2匹います");
    expect(conflictStatus(evaluateBoard(sample, [2, 11]))).toBe("同じ色に2匹います");
    expect(conflictStatus(evaluateBoard(sample, [0, 5]))).toBe("隣り合っています");
  });

  it("uses a different color for every region", () => {
    expect(new Set(REGION_PALETTE.map((paint) => paint.color)).size).toBe(11);
    const puzzles = ["normal", "hard", "ultra"].flatMap(
      (name) => JSON.parse(readFileSync(new URL(`../src/data/puzzles-${name}.json`, import.meta.url), "utf8")) as Puzzle[],
    );
    const wide = puzzles.find((puzzle) => puzzle.difficulty === "ultra" && puzzle.size === 11);
    expect(wide?.size).toBe(11);
    const apart = [
      ["#5c76b3", "#6dbce7"],
      ["#e5bb4b", "#ffab6d"],
      ["#b0d995", "#4bb5b3"],
    ];
    for (const puzzle of puzzles) {
      const paints = paintFor(puzzle);
      const allowed = new Set(REGION_PALETTE.slice(0, puzzle.size).map((paint) => paint.color));
      expect(new Set(paints.map((paint) => paint.color)).size, puzzle.id).toBe(puzzle.size);
      for (const paint of paints) expect(allowed.has(paint.color), puzzle.id).toBe(true);
      expect(adjacentPaintGap(puzzle), puzzle.id).toBeGreaterThan(0);
      for (let index = 0; index < puzzle.regions.length; index += 1) {
        const row = Math.floor(index / puzzle.size);
        const col = index % puzzle.size;
        for (const [dr, dc] of [
          [1, 0],
          [0, 1],
        ] as const) {
          const rr = row + dr;
          const cc = col + dc;
          if (rr >= puzzle.size || cc >= puzzle.size) continue;
          const left = paints[puzzle.regions[index]!]!.color;
          const right = paints[puzzle.regions[rr * puzzle.size + cc]!]!.color;
          for (const [a, b] of apart) {
            expect((left === a && right === b) || (left === b && right === a), puzzle.id).toBe(false);
          }
        }
      }
    }
  });

  it("formats the timer", () => {
    expect(formatTime(0)).toBe("0:00");
    expect(formatTime(65_000)).toBe("1:05");
  });
});

describe("solver", () => {
  it("finds one solution for the sample", () => {
    const result = countSolutions(sample.size, sample.regions, sample.givens, 2);
    expect(result.count).toBe(1);
    expect(result.solution).toEqual(sample.solution);
    expect(regionsAreConnected(sample.size, sample.regions)).toBe(true);
  });

  it("deduces the sample from the given cat", () => {
    const trace = tracePuzzle(sample, { locks: true, contradiction: true });
    expect(trace.solved).toBe(true);
    const hint = nextGuidance(sample, Array(16).fill("empty"));
    expect(hint).not.toBeNull();
    expect(hint?.reason.length).toBeGreaterThan(0);
  });
});

describe("built-in puzzles", () => {
  const packs = {
    // 番外 boards (puzzles-extra.json) carry normal-201… ids.
    normal: ["normal", "extra", "extra-2", "extra-3"].flatMap((name) => JSON.parse(readFileSync(new URL(`../src/data/puzzles-${name}.json`, import.meta.url), "utf8")) as Puzzle[]),
    hard: JSON.parse(readFileSync(new URL("../src/data/puzzles-hard.json", import.meta.url), "utf8")) as Puzzle[],
    ultra: JSON.parse(readFileSync(new URL("../src/data/puzzles-ultra.json", import.meta.url), "utf8")) as Puzzle[],
  };

  it("follows the size ladder, the unlock rule, and has no rotated duplicates", () => {
    expect(quotaTotal()).toBe(150);
    // 150 in the three packs, plus the 番外 boards (normal-201…, scripts/gen/build-extra.ts).
    expect(CATALOG.filter((meta) => meta.level < EXTRA_FROM)).toHaveLength(150);
    const extra = CATALOG.filter((meta) => meta.level >= EXTRA_FROM).map((meta) => meta.id);
    expect(extra.length).toBeGreaterThan(0);
    expect(extra).toEqual(Array.from({ length: extra.length }, (_, i) => `normal-${EXTRA_FROM + i}`));
    expect(unlockedCount(50, 0)).toBe(10);
    expect(unlockedCount(50, 1)).toBe(10);
    expect(unlockedCount(50, 10)).toBe(20);
    expect(unlockedCount(50, 40)).toBe(50);
    const keys = new Set<string>();
    const tallies = new Map<string, number>();
    for (const puzzle of [...packs.normal, ...packs.hard, ...packs.ultra]) {
      if (puzzle.level >= EXTRA_FROM) continue;
      const tier = ratePuzzle(puzzle).tier;
      const key = `${puzzle.difficulty}:${puzzle.size}:${puzzle.givens.length}:${tier}`;
      tallies.set(key, (tallies.get(key) ?? 0) + 1);
    }
    for (const quota of QUOTAS) {
      expect(tallies.get(`${quota.difficulty}:${quota.size}:${quota.givens}:${quota.tier}`), `${quota.difficulty} ${quota.size} ${quota.tier}`).toBe(quota.count);
    }
    for (const puzzle of [...packs.normal, ...packs.hard, ...packs.ultra]) {
      expect(regionsAreConnected(puzzle.size, puzzle.regions), puzzle.id).toBe(true);
      expect(evaluateBoard(puzzle, solutionIndexes(puzzle)).solved, puzzle.id).toBe(true);
      const key = canonicalKey(puzzle);
      expect(keys.has(key), puzzle.id).toBe(false);
      keys.add(key);
      const meta = CATALOG.find((item) => item.id === puzzle.id);
      // 番外 boards: the first 100 carry a short digest of the key, later ones their id (extra-index.ts).
      expect(meta?.hash).toBe(puzzle.level < EXTRA_FROM ? key : puzzle.level < EXTRA_FROM + 100 ? shortHash(key) : puzzle.id);
    }
  }, 180_000);

  it("solves one board of each tier, and needs two assumptions only for nested", () => {
    const normal = packs.normal.find((puzzle) => puzzle.id === "normal-1")!;
    const lock = packs.hard.find((puzzle) => puzzle.id === "hard-1")!;
    const contra = packs.hard.find((puzzle) => !tracePuzzle(puzzle, { locks: true, contradiction: false }).solved)!;
    const nested = packs.ultra.find((puzzle) => ratePuzzle(puzzle).tier === "nested")!;
    expect(tracePuzzle(normal, { locks: false, contradiction: false }).solved).toBe(true);
    expect(tracePuzzle(lock, { locks: false, contradiction: false }).solved).toBe(false);
    expect(tracePuzzle(lock, { locks: true, contradiction: false }).solved).toBe(true);
    expect(tracePuzzle(contra, { locks: true, contradiction: false }).solved).toBe(false);
    expect(tracePuzzle(contra, { locks: true, contradiction: true, depth: 1 }).solved).toBe(true);
    expect(tracePuzzle(nested, { locks: true, contradiction: true, depth: 1 }).solved).toBe(false);
    expect(tracePuzzle(nested, { locks: true, contradiction: true, depth: 2 }).solved).toBe(true);
    const counted = countSolutions(nested.size, nested.regions, nested.givens, 2);
    expect(counted.count).toBe(1);
  }, 60_000);

  it("keeps an old clear when the level numbers move", () => {
    const legacy = JSON.parse(readFileSync(new URL("../src/data/legacy-puzzles.json", import.meta.url), "utf8")) as Puzzle[];
    const kept = legacy.find((puzzle) => LEGACY_MAP[puzzle.id]);
    const dropped = legacy.find((puzzle) => !LEGACY_MAP[puzzle.id]);
    expect(dropped).toBeTruthy();
    const migrated = migrateSave({
      version: 1,
      cleared: {
        ...(kept ? { [kept.id]: { elapsedMs: 4200, hintsUsed: 1 } } : {}),
        [dropped!.id]: { elapsedMs: 1000, hintsUsed: 0 },
      },
      games: {},
      lastPuzzleId: kept?.id ?? dropped!.id,
    });
    expect(migrated.schemaVersion).toBe(4);
    expect(Object.values(migrated.progress.cleared).some((record) => record.bestMs === 1000)).toBe(false);
    if (kept) {
      const hash = LEGACY_MAP[kept.id];
      expect(hash).toBeTruthy();
      expect(migrated.progress.cleared[hash!]?.bestMs).toBe(4200);
      expect(migrated.lastPuzzleId).toBe(CATALOG.find((meta) => meta.hash === hash)?.id ?? null);
    } else {
      expect(migrated.lastPuzzleId).toBeNull();
      expect(migrated.progress.cleared).toEqual({});
    }
  });

  it("remaps a version-1 clear when the fingerprint is still in the catalog", () => {
    const meta = CATALOG[0]!;
    const migrated = migrateSave(
      {
        version: 1,
        cleared: { "old-1": { elapsedMs: 4200, hintsUsed: 1 }, "old-2": { elapsedMs: 1000, hintsUsed: 0 } },
        games: {},
        lastPuzzleId: "old-1",
      },
      { "old-1": meta.hash },
      CATALOG,
    );
    expect(migrated.lastPuzzleId).toBe(meta.id);
    expect(migrated.progress.cleared[meta.hash]?.bestMs).toBe(4200);
    expect(Object.values(migrated.progress.cleared).some((record) => record.bestMs === 1000)).toBe(false);
  });
});

describe("generator", () => {
  it("leaves a puzzle that already clears the fun bar unchanged", () => {
    const puzzle = JSON.parse(readFileSync(new URL("../src/data/puzzles-hard.json", import.meta.url), "utf8")) as Puzzle[];
    const lock = puzzle.find((item) => item.id === "hard-1");
    expect(lock).toBeTruthy();
    expect(polishPuzzle(lock!, "lock", mulberry32(1))).toBe(lock);
  });

  it("keeps at most one single cell on a unique board", () => {
    const spec = { difficulty: "normal" as const, size: 6, givens: 0, style: "skew" as const, minRegion: 1, maxRegion: 36 };
    let checked = 0;
    for (let seed = 1; seed < 40 && checked < 12; seed += 1) {
      const puzzle = generateUnique(spec, seed);
      if (!puzzle) continue;
      checked += 1;
      expect(singletonCount(puzzle.regions)).toBeLessThanOrEqual(1);
    }
    expect(checked).toBeGreaterThanOrEqual(8);
  });

  it("repeats a seeded search", () => {
    const request = { size: 6, tier: "singles" as const, count: 2, seed: 123, givens: 1, difficulty: "normal" as const };
    const first = searchPuzzles(request);
    const second = searchPuzzles(request);
    expect(first).toHaveLength(2);
    expect(second.map((item) => item.puzzle.regions)).toEqual(first.map((item) => item.puzzle.regions));
  });

  it("builds a unique normal puzzle from a fixed seed", () => {
    let found = null;
    for (let seed = 1000; seed < 1300; seed += 1) {
      const attempt = attemptPuzzle(SPECS.normal, seed, 1);
      if (attempt.puzzle) {
        found = attempt.puzzle;
        break;
      }
    }
    expect(found).not.toBeNull();
    const puzzle = found!;
    const counted = countSolutions(puzzle.size, puzzle.regions, puzzle.givens, 2);
    expect(counted.count).toBe(1);
    expect(counted.solution).toEqual(puzzle.solution);
    expect(regionsAreConnected(puzzle.size, puzzle.regions)).toBe(true);
    const cats = placedCats(puzzle, Array(puzzle.size * puzzle.size).fill("empty"));
    expect(cats).toEqual(puzzle.givens);
    expect(evaluateBoard(puzzle, puzzle.solution.map((col, row) => row * puzzle.size + col)).solved).toBe(true);
  });
});
