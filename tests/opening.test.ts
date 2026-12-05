import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { isThoughtful, measurePuzzle, minRegionFor, regionShape } from "../src/game/opening.ts";
import type { Puzzle } from "../src/game/types.ts";

describe("region shape", () => {
  it("counts a 1-cell region and a short straight region", () => {
    expect(regionShape(2, [0, 0, 1, 1])).toMatchObject({ tiny: 2, shortStraight: 2, min: 2 });
    expect(regionShape(2, [0, 1, 1, 1]).tiny).toBe(1);
    const line = regionShape(3, [0, 0, 0, 1, 1, 1, 2, 2, 2]);
    expect(line.shortStraight).toBe(3);
    expect(line.tiny).toBe(0);
  });

  it("asks for a larger minimum after the easy levels", () => {
    expect(minRegionFor("normal", 5)).toBe(1);
    expect(minRegionFor("normal", 6)).toBe(3);
    expect(minRegionFor("hard", 6)).toBe(4);
    expect(minRegionFor("ultra", 6)).toBe(4);
  });
});

describe("opening", () => {
  it("keeps the first later board from being solved at a glance", () => {
    const pack = JSON.parse(readFileSync(new URL("../src/data/puzzles-normal.json", import.meta.url), "utf8")) as Puzzle[];
    const puzzle = pack.find((item) => item.level === 6)!;
    const shape = regionShape(puzzle.size, puzzle.regions);
    const opening = measurePuzzle(puzzle);
    expect(shape.tiny).toBe(0);
    expect(opening.instantCats).toBe(0);
    expect(isThoughtful(puzzle, opening, shape, 3)).toBe(true);
    expect(opening.human).toBeGreaterThan(0);
  });
});
