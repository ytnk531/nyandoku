import { describe, expect, it } from "vitest";
import hard from "../src/data/puzzles-hard.json";
import normal from "../src/data/puzzles-normal.json";
import ultra from "../src/data/puzzles-ultra.json";
import { huntToNextCat, NUDGE_FLOOR_MS, nudgeAfterMs, rightCatCount, stuckAfterMs } from "../src/game/stuck.ts";
import type { Puzzle } from "../src/game/types.ts";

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

describe("adaptive nudge", () => {
  const puzzles = [...(normal as Puzzle[]), ...(hard as Puzzle[]), ...(ultra as Puzzle[])];
  const byId = (id: string) => puzzles.find((p) => p.id === id)!;

  it("never waits longer than the size allows, nor less than the floor", () => {
    for (const puzzle of puzzles.slice(0, 40)) {
      const wait = nudgeAfterMs(puzzle, []);
      expect(wait).toBeLessThanOrEqual(stuckAfterMs(puzzle.size));
      expect(wait).toBeGreaterThanOrEqual(NUDGE_FLOOR_MS);
    }
  });

  it("nudges sooner when the next cat is a glance than when it is a hunt", () => {
    const easy = byId("normal-1");
    expect(nudgeAfterMs(easy, [])).toBeLessThan(stuckAfterMs(easy.size) / 2);
    const waits = puzzles.filter((p) => p.size === 11).map((p) => nudgeAfterMs(p, []));
    expect(Math.max(...waits)).toBe(stuckAfterMs(11));
  });

  it("measures from right cats only", () => {
    const puzzle = byId("normal-12");
    const wrong = [...Array(puzzle.size * puzzle.size).keys()].filter((cell) => puzzle.solution[Math.floor(cell / puzzle.size)] !== cell % puzzle.size).slice(0, 3);
    expect(huntToNextCat(puzzle, wrong)).toBe(huntToNextCat(puzzle, []));
  });
});
