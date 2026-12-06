import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { countSolutions } from "../src/game/solver.ts";
import { HUMAN_FUN_MIN, scoreHuman, specFor, specGap } from "../src/game/human-score.ts";
import { measurePuzzle, regionShape } from "../src/game/opening.ts";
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

  it("places no cat at a glance, needs its key technique, and never a guess", () => {
    const difficulty: Record<Difficulty, number[]> = { normal: [], hard: [], ultra: [] };
    for (const pack of packs) {
      for (const puzzle of pack) {
        if (puzzle.level <= 5) continue;
        const opening = measurePuzzle(puzzle);
        expect(opening.instantCats, puzzle.id).toBe(0);
        expect(countSolutions(puzzle.size, puzzle.regions, puzzle.givens, 2).count, puzzle.id).toBe(1);
        const scores = scoreHuman(puzzle);
        const spec = specFor(puzzle.difficulty, puzzle.level)!;
        expect(specGap(scores, spec), `${puzzle.id} ${scores.key} x${scores.keyMoves} climax ${scores.climaxes}`).toBe(0);
        expect(scores.trials, puzzle.id).toBe(0);
        expect(scores.fun, puzzle.id).toBeGreaterThanOrEqual(HUMAN_FUN_MIN);
        difficulty[puzzle.difficulty].push(scores.difficulty);
      }
    }
    const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
    expect(mean(difficulty.normal)).toBeLessThan(mean(difficulty.hard));
    expect(mean(difficulty.hard)).toBeLessThan(mean(difficulty.ultra));
  }, 180_000);
});
