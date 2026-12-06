import { describe, expect, it } from "vitest";
import { autoMarks, isStartingBoard, startingBoard } from "../src/game/auto-mark.ts";
import type { Puzzle } from "../src/game/types.ts";

// 4x4, regions by row pairs/columns; one fixed cat at (0,1).
const puzzle = {
  id: "t",
  size: 4,
  regions: [0, 0, 1, 1, 0, 0, 1, 1, 2, 2, 3, 3, 2, 2, 3, 3],
  givens: [1],
  solution: [1, 3, 0, 2],
} as unknown as Puzzle;

describe("starting board", () => {
  it("is empty when the setting is off", () => {
    expect(startingBoard(puzzle, false).every((cell) => cell === "empty")).toBe(true);
  });

  it("marks the row, column, color and neighbors of each fixed cat, never the cat itself", () => {
    const board = startingBoard(puzzle, true);
    const marked = board.flatMap((cell, index) => (cell === "mark" ? [index] : []));
    // row 0: 0,2,3; column 1: 5,9,13; color 0: 4; neighbors: 6
    expect(marked).toEqual([0, 2, 3, 4, 5, 6, 9, 13]);
    expect(board[1]).toBe("empty");
    expect(marked).toEqual(autoMarks(puzzle, startingBoard(puzzle, false), 1).map((change) => change.index));
  });

  it("never marks a cell of the solution", () => {
    const board = startingBoard(puzzle, true);
    puzzle.solution.forEach((col, row) => expect(board[row * puzzle.size + col]).not.toBe("mark"));
  });

  it("recognizes both starting boards as untouched, and nothing else", () => {
    expect(isStartingBoard(puzzle, startingBoard(puzzle, true))).toBe(true);
    expect(isStartingBoard(puzzle, startingBoard(puzzle, false))).toBe(true);
    const played = startingBoard(puzzle, true);
    played[7] = "cat";
    expect(isStartingBoard(puzzle, played)).toBe(false);
  });
});
