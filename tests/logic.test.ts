import { describe, expect, it } from "vitest";
import { PUZZLES } from "../src/data/puzzles.ts";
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
  it("each board has one solution and can be deduced", () => {
    expect(PUZZLES.length).toBe(18);
    for (const puzzle of PUZZLES) {
      const result = countSolutions(puzzle.size, puzzle.regions, puzzle.givens, 2);
      expect(result.count, puzzle.id).toBe(1);
      expect(result.solution).toEqual(puzzle.solution);
      expect(evaluateBoard(puzzle, solutionIndexes(puzzle)).solved).toBe(true);
      expect(tracePuzzle(puzzle, { locks: true, contradiction: true }).solved).toBe(true);
      expect(regionsAreConnected(puzzle.size, puzzle.regions)).toBe(true);
    }
  });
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
