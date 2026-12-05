import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { countSolutions } from "../src/game/solver.ts";
import { isThoughtful, logicCap, measurePuzzle, minRegionFor, regionShape } from "../src/game/opening.ts";
import type { Difficulty, Puzzle } from "../src/game/types.ts";

const packs = (["normal", "hard", "ultra"] as const).map((difficulty) => {
  return JSON.parse(readFileSync(new URL(`../src/data/puzzles-${difficulty}.json`, import.meta.url), "utf8")) as Puzzle[];
});

describe("thoughtful puzzles", () => {
  it("keeps a one-cell or two-cell region off the later boards", () => {
    for (const pack of packs) {
      for (const puzzle of pack) {
        if (puzzle.level <= 5) continue;
        const shape = regionShape(puzzle.size, puzzle.regions);
        expect(shape.tiny, puzzle.id).toBe(0);
        expect(shape.shortStraight, puzzle.id).toBe(0);
        const relaxed = new Set(["ultra-24", "ultra-26", "ultra-29", "ultra-46"]);
        const floor = puzzle.difficulty === "normal" ? 3 : relaxed.has(puzzle.id) ? 3 : 4;
        expect(shape.min, puzzle.id).toBeGreaterThanOrEqual(floor);
      }
    }
  });

  it("does not place a cat by a simple rule at the start, and needs a guess", () => {
    const human: Record<Difficulty, number[]> = { normal: [], hard: [], ultra: [] };
    for (const pack of packs) {
      for (const puzzle of pack) {
        if (puzzle.level <= 5) continue;
        const shape = regionShape(puzzle.size, puzzle.regions);
        const opening = measurePuzzle(puzzle);
        const floor = Math.min(minRegionFor(puzzle.difficulty, puzzle.level), shape.min);
        expect(opening.instantCats, puzzle.id).toBe(0);
        expect(opening.logicCats, puzzle.id).toBeLessThanOrEqual(logicCap(puzzle.difficulty, puzzle.size));
        expect(isThoughtful(puzzle, opening, shape, floor), puzzle.id).toBe(true);
        expect(countSolutions(puzzle.size, puzzle.regions, puzzle.givens, 2).count, puzzle.id).toBe(1);
        human[puzzle.difficulty].push(opening.human);
      }
    }
    const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
    expect(mean(human.normal)).toBeLessThan(mean(human.hard));
    expect(mean(human.hard)).toBeLessThan(mean(human.ultra));
  }, 180_000);
});
