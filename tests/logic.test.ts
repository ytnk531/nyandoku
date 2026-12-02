import { describe, expect, it } from "vitest";
import { BANDS, bandCount, interleave } from "../src/game/bands.ts";
import { PUZZLES, unlockedCount } from "../src/game/catalog.ts";
import { nextGuidance, tracePuzzle } from "../src/game/deduce.ts";
import { attemptPuzzle, regionsAreConnected, SPECS } from "../src/game/generate.ts";
import { describeReport, evaluateBoard, formatTime, placedCats, solutionIndexes } from "../src/game/rules.ts";
import { countSolutions } from "../src/game/solver.ts";
import type { Puzzle } from "../src/game/types.ts";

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
  it("follows the original size ladder and unlock rule", () => {
    expect(PUZZLES).toHaveLength(311);
    expect(unlockedCount(50, 0)).toBe(10);
    expect(unlockedCount(50, 1)).toBe(15);
    expect(unlockedCount(125, 0)).toBe(10);
    expect(unlockedCount(125, 23)).toBe(125);
    expect(interleave(3, 7).filter((slot) => slot === "lock")).toHaveLength(3);
    const cursor = { normal: 1, hard: 1, ultra: 1 };
    for (const band of BANDS) {
      const start = cursor[band.difficulty];
      const slice = PUZZLES.filter(
        (puzzle) => puzzle.difficulty === band.difficulty && puzzle.level >= start && puzzle.level < start + bandCount(band),
      );
      expect(slice, `${band.difficulty} ${band.size}`).toHaveLength(bandCount(band));
      for (const puzzle of slice) {
        expect(puzzle.size, puzzle.id).toBe(band.size);
        expect(puzzle.givens, puzzle.id).toHaveLength(band.givens);
        expect(puzzle.regions, puzzle.id).toHaveLength(band.size * band.size);
        expect(regionsAreConnected(puzzle.size, puzzle.regions), puzzle.id).toBe(true);
        expect(evaluateBoard(puzzle, solutionIndexes(puzzle)).solved, puzzle.id).toBe(true);
        const seen = new Set(puzzle.solution.map((col, row) => puzzle.regions[row * puzzle.size + col]));
        expect(seen.size, puzzle.id).toBe(puzzle.size);
      }
      cursor[band.difficulty] = start + bandCount(band);
    }
  });

  it("rates a board from each difficulty the way the ladder requires", () => {
    const normal = PUZZLES.find((puzzle) => puzzle.id === "normal-1");
    const hard = PUZZLES.find((puzzle) => puzzle.id === "hard-1");
    const ultra = PUZZLES.find((puzzle) => puzzle.id === "ultra-1");
    const largest = PUZZLES.find((puzzle) => puzzle.id === "ultra-136");
    expect(normal && hard && ultra && largest).toBeTruthy();
    expect(tracePuzzle(normal!, { locks: false, contradiction: false }).solved).toBe(true);
    expect(tracePuzzle(hard!, { locks: false, contradiction: false }).solved).toBe(false);
    expect(tracePuzzle(hard!, { locks: true, contradiction: false }).solved).toBe(true);
    expect(tracePuzzle(ultra!, { locks: false, contradiction: false }).solved).toBe(false);
    expect(tracePuzzle(ultra!, { locks: true, contradiction: true }).solved).toBe(true);
    const counted = countSolutions(largest!.size, largest!.regions, largest!.givens, 2);
    expect(counted.count).toBe(1);
    expect(counted.solution).toEqual(largest!.solution);
    expect(tracePuzzle(largest!, { locks: true, contradiction: true }).solved).toBe(true);
  }, 60_000);
});

describe("generator", () => {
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
