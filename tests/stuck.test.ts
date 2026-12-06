import { describe, expect, it } from "vitest";
import { rightCatCount, stuckAfterMs } from "../src/game/stuck.ts";

describe("stuck nudge", () => {
  it("waits longer on bigger boards", () => {
    expect(stuckAfterMs(6)).toBe(180_000);
    expect(stuckAfterMs(11)).toBeGreaterThan(stuckAfterMs(8));
  });

  it("counts only cats where the solution has them", () => {
    const puzzle = { size: 3, solution: [0, 2, 1] };
    expect(rightCatCount(puzzle, [0, 5, 6])).toBe(2);
  });
});
