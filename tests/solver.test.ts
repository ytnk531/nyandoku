import { describe, expect, it } from "vitest";
import normal from "../src/data/puzzles-normal.json";
import { mulberry32 } from "../src/game/rng.ts";
import { countSolutions, stillUniqueAfterRecolor } from "../src/game/solver.ts";
import type { Puzzle } from "../src/game/types.ts";

/** Every answer by brute force over column orders: slow, but shares no code with the solver. */
function bruteAnswers(size: number, regions: readonly number[], givens: readonly number[] = []): number[][] {
  const out: number[][] = [];
  const cols: number[] = [];
  const walk = (row: number) => {
    if (row === size) {
      const colors = new Set(cols.map((col, r) => regions[r * size + col]));
      const hasGivens = givens.every((cell) => cols[Math.floor(cell / size)] === cell % size);
      if (colors.size === size && hasGivens) out.push(cols.slice());
      return;
    }
    for (let col = 0; col < size; col += 1) {
      if (cols.includes(col)) continue;
      if (row > 0 && Math.abs(cols[row - 1]! - col) <= 1) continue;
      cols.push(col);
      walk(row + 1);
      cols.pop();
    }
  };
  walk(0);
  return out;
}

const boards = (normal as Puzzle[]).filter((puzzle) => puzzle.size <= 8).slice(0, 8);

/** Recolor one or two cells to a neighbor's color, like the generators do. */
function recolored(puzzle: Puzzle, rng: ReturnType<typeof mulberry32>): { regions: number[]; cells: number[] } {
  const { size } = puzzle;
  const regions = puzzle.regions.slice();
  const cells: number[] = [];
  for (let n = 0; n < 1 + rng.int(2); n += 1) {
    const cell = rng.int(size * size);
    const near = [cell - 1, cell + 1, cell - size, cell + size].filter((other) => other >= 0 && other < size * size);
    regions[cell] = regions[near[rng.int(near.length)]!]!;
    cells.push(cell);
  }
  return { regions, cells };
}

describe("countSolutions", () => {
  it("agrees with brute force on answers and their count", () => {
    const rng = mulberry32(7);
    for (const puzzle of boards) {
      for (let k = 0; k < 15; k += 1) {
        const { regions } = k === 0 ? { regions: puzzle.regions } : recolored(puzzle, rng);
        for (const givens of [[], puzzle.givens]) {
          const all = bruteAnswers(puzzle.size, regions, givens);
          const found = countSolutions(puzzle.size, regions, givens, 2);
          expect(found.count).toBe(Math.min(all.length, 2));
          for (const answer of [found.solution, found.other]) {
            if (answer) expect(all).toContainEqual(answer);
          }
        }
      }
    }
    expect(boards.length).toBeGreaterThan(4);
  });
});

describe("stillUniqueAfterRecolor", () => {
  it("matches a full count after recoloring cells of a one-answer board", () => {
    const rng = mulberry32(11);
    let unique = 0;
    let broken = 0;
    for (const puzzle of boards) {
      for (let k = 0; k < 40; k += 1) {
        const { regions, cells } = recolored(puzzle, rng);
        const all = bruteAnswers(puzzle.size, regions, puzzle.givens);
        const expected = all.length === 1 && all[0]!.every((col, row) => col === puzzle.solution[row]);
        expect(stillUniqueAfterRecolor(puzzle.size, regions, puzzle.givens, puzzle.solution, cells)).toBe(expected);
        if (expected) unique += 1;
        else broken += 1;
      }
    }
    // Both outcomes are exercised.
    expect(unique).toBeGreaterThan(10);
    expect(broken).toBeGreaterThan(10);
  });
});
