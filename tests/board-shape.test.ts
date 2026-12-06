import { describe, expect, it } from "vitest";
import { joins } from "../src/components/Board.tsx";

describe("color areas drawn as one shape", () => {
  // 0 0 1
  // 0 1 1
  // 2 2 1
  const puzzle = { size: 3, regions: [0, 0, 1, 0, 1, 1, 2, 2, 1] };

  it("joins a cell only to same-color neighbors", () => {
    expect(joins(puzzle, 0)).toEqual({ up: false, down: true, left: false, right: true, downRight: false });
    expect(joins(puzzle, 4)).toEqual({ up: false, down: false, left: false, right: true, downRight: true });
    expect(joins(puzzle, 5)).toEqual({ up: true, down: true, left: true, right: false, downRight: false });
  });

  it("does not join across the board edge", () => {
    expect(joins(puzzle, 8)).toEqual({ up: true, down: false, left: false, right: false, downRight: false });
  });
});
