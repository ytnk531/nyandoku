import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { newTechniques, parseSeen } from "../src/game/technique-intro.ts";
import type { Puzzle } from "../src/game/types.ts";

const pack = (mode: string) => JSON.parse(readFileSync(new URL(`../src/data/puzzles-${mode}.json`, import.meta.url), "utf8")) as Puzzle[];

describe("technique introductions", () => {
  it("come when a mode first needs a technique, and only once", () => {
    const normal = pack("normal");
    expect(newTechniques(normal[0]!, [])).toEqual([]);
    const first = normal.findIndex((puzzle) => newTechniques(puzzle, []).length > 0);
    expect(first).toBeGreaterThanOrEqual(5);
    const lessons = newTechniques(normal[first]!, []);
    expect(lessons.length).toBeGreaterThan(0);
    expect(newTechniques(normal[first]!, lessons)).toEqual([]);
  });

  it("read a broken stored list as empty", () => {
    expect(parseSeen("{")).toEqual([]);
    expect(parseSeen(null)).toEqual([]);
    expect(parseSeen('["lock", 3]')).toEqual(["lock"]);
  });
});
