import { describe, expect, it } from "vitest";
import ladder from "../src/data/ladder.json";
import normalPack from "../src/data/puzzles-normal.json";
import hardPack from "../src/data/puzzles-hard.json";
import ultraPack from "../src/data/puzzles-ultra.json";
import { traceHuman } from "../src/game/human.ts";
import { orientPuzzle } from "../src/game/canonical.ts";
import { DEFAULT_PARAMS, huntSearchTimes, moveSearchTimes, searchTime, stableSearchTime, type SearchParams } from "../src/game/search-time.ts";
import type { Puzzle } from "../src/game/types.ts";

const puzzles = [...normalPack, ...hardPack, ...ultraPack] as Puzzle[];
const byId = new Map(puzzles.map((puzzle) => [puzzle.id, puzzle]));
const items = (ladder as { id: string; chapter: string }[]).map((entry) => {
  const puzzle = byId.get(entry.id)!;
  return { chapter: entry.chapter, puzzle, trace: traceHuman(puzzle, { trials: false }) };
});

function ranks(values: number[]): number[] {
  const order = values.map((value, index) => [value, index] as const).sort((a, b) => a[0] - b[0]);
  const out = new Array<number>(values.length);
  order.forEach(([, index], rank) => (out[index] = rank));
  return out;
}

function spearman(a: number[], b: number[]): number {
  const ra = ranks(a);
  const rb = ranks(b);
  const n = a.length;
  let d = 0;
  for (let i = 0; i < n; i += 1) d += (ra[i]! - rb[i]!) ** 2;
  return 1 - (6 * d) / (n * (n * n - 1));
}

describe("search time (simulated scanning)", () => {
  it("counts every reasoned move, singles included, and nothing for notes", () => {
    const { puzzle, trace } = items[0]!;
    const times = moveSearchTimes(puzzle, trace);
    trace.moves.forEach((move, index) => {
      if (move.technique === "memo") expect(times[index]).toBe(0);
      else expect(times[index]).toBeGreaterThan(0);
    });
  });

  it("keeps the order inside each chapter when its constants change", () => {
    // The model's shape, not its tuning, should decide which puzzle takes longer.
    const variants: SearchParams[] = [
      { ...DEFAULT_PARAMS, absent: 0.3 },
      { ...DEFAULT_PARAMS, absent: 1 },
      { ...DEFAULT_PARAMS, local: 0 },
      { ...DEFAULT_PARAMS, local: 0.5 },
      { ...DEFAULT_PARAMS, look: { ...DEFAULT_PARAMS.look, count: (k) => 0.6 * (k - 1) } },
      { ...DEFAULT_PARAMS, look: { ...DEFAULT_PARAMS.look, count: (k) => 2.4 * (k - 1) } },
      { ...DEFAULT_PARAMS, look: { ...DEFAULT_PARAMS.look, attack: 1.2 } },
    ];
    for (const chapter of ["attack", "pair", "group"]) {
      const inChapter = items.filter((item) => item.chapter === chapter);
      const base = inChapter.map((item) => searchTime(item.puzzle, item.trace));
      for (const params of variants) {
        const varied = inChapter.map((item) => searchTime(item.puzzle, item.trace, params));
        expect(spearman(base, varied)).toBeGreaterThan(0.9);
      }
    }
  });
});

describe("hunts", () => {
  it("split the search time at each cat and add up to the whole before the last cat", () => {
    const puzzle = (normalPack as Puzzle[]).find((p) => p.id === "normal-9")!;
    const trace = traceHuman(puzzle, { trials: false });
    const hunts = huntSearchTimes(puzzle, trace);
    expect(hunts.length).toBe(trace.moves.filter((m) => m.cats.length > 0).length);
    expect(hunts.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(searchTime(puzzle, trace) + 1e-9);
    // normal-9 opens with a long hunt before its first cat.
    expect(hunts[0]).toBe(Math.max(...hunts));
  });
});

describe("stable search time", () => {
  it("does not depend on which way the board faces", () => {
    for (const id of ["normal-9", "hard-37", "ultra-33"]) {
      const puzzle = byId.get(id)!;
      const base = stableSearchTime(puzzle, traceHuman(puzzle, { trials: false }));
      for (const kind of [1, 3, 6]) {
        const turned = orientPuzzle(puzzle, kind);
        expect(stableSearchTime(turned, traceHuman(turned, { trials: false }))).toBeCloseTo(base, 6);
      }
    }
  });
});
