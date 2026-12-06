import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HUMAN_TIER, summarizeHuman, traceHuman } from "../src/game/human.ts";
import type { Puzzle } from "../src/game/types.ts";

const puzzles = (["normal", "hard", "ultra"] as const).flatMap((difficulty) => {
  return JSON.parse(readFileSync(new URL(`../src/data/puzzles-${difficulty}.json`, import.meta.url), "utf8")) as Puzzle[];
});

describe("human solver", () => {
  it("solves every puzzle in the pack", () => {
    for (const puzzle of puzzles) {
      const trace = traceHuman(puzzle);
      expect(trace.solved, puzzle.id).toBe(true);
      expect(trace.stuck, puzzle.id).toBe(false);
    }
  });

  it("never rules out an answer cell and only places answer cats", () => {
    for (const puzzle of puzzles) {
      const answer = new Set(puzzle.solution.map((col, row) => row * puzzle.size + col));
      for (const move of traceHuman(puzzle).moves) {
        for (const cell of move.marks) expect(answer.has(cell), `${puzzle.id} ${move.technique} ${cell}`).toBe(false);
        for (const cell of move.cats) expect(answer.has(cell), `${puzzle.id} ${move.technique} ${cell}`).toBe(true);
      }
    }
  });

  it("solves the first five normal and hard levels without counting or trials", () => {
    for (const puzzle of puzzles) {
      if (puzzle.level > 5 || puzzle.difficulty === "ultra") continue;
      expect(summarizeHuman(traceHuman(puzzle)).hardestTier, puzzle.id).toBeLessThanOrEqual(HUMAN_TIER.lock);
    }
  });

  it("ramps ultra 1–5 from attack to a first three-color count, never easier than the level before", () => {
    const tiers = puzzles
      .filter((puzzle) => puzzle.difficulty === "ultra" && puzzle.level <= 5)
      .sort((a, b) => a.level - b.level)
      .map((puzzle) => summarizeHuman(traceHuman(puzzle)).hardestTier);
    expect(tiers[0]).toBe(HUMAN_TIER.attack);
    expect(tiers[4]).toBe(HUMAN_TIER["count-n"]);
    for (let i = 1; i < tiers.length; i += 1) expect(tiers[i]!).toBeGreaterThanOrEqual(tiers[i - 1]!);
  });

  it("names a counting move by how many colors or lines it counts", () => {
    for (const puzzle of puzzles) {
      for (const move of traceHuman(puzzle).moves) {
        if (move.technique === "count-2") expect(move.span).toBe(2);
        if (move.technique === "count-n") expect(move.span).toBeGreaterThanOrEqual(3);
        expect(move.options, puzzle.id).toBeGreaterThanOrEqual(1);
      }
    }
  });
});
