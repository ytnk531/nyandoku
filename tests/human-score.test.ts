import { describe, expect, it } from "vitest";
import normalPack from "../src/data/puzzles-normal.json";
import hardPack from "../src/data/puzzles-hard.json";
import ultraPack from "../src/data/puzzles-ultra.json";
import { humanEffort, scoreHuman } from "../src/game/human-score.ts";
import { traceHuman } from "../src/game/human.ts";
import type { Puzzle } from "../src/game/types.ts";

const all = [...normalPack, ...hardPack, ...ultraPack] as Puzzle[];
const scored = all.map((puzzle) => ({ puzzle, scores: scoreHuman(puzzle) }));

describe("human difficulty", () => {
  it("tells count-n puzzles apart instead of pinning them at the top of the band", () => {
    // The old formula put every 11×11 count-n puzzle at 67–69.
    const groups = scored.filter((row) => row.scores.key === "count-n").map((row) => row.scores.difficulty);
    expect(Math.max(...groups) - Math.min(...groups)).toBeGreaterThanOrEqual(6);
    expect(new Set(groups).size).toBeGreaterThanOrEqual(7);
  });

  it("keeps each technique below the next technique's floor", () => {
    const order = ["single", "lock", "attack", "count-2", "count-n"] as const;
    for (let index = 1; index < order.length; index += 1) {
      const below = scored.filter((row) => row.scores.key === order[index - 1]).map((row) => row.scores.difficulty);
      const above = scored.filter((row) => row.scores.key === order[index]).map((row) => row.scores.difficulty);
      if (below.length === 0 || above.length === 0) continue;
      expect(Math.max(...below)).toBeLessThan(Math.min(...above));
    }
  });

  it("costs more to count more colors at once", () => {
    const puzzle = all.find((item) => traceHuman(item).moves.some((move) => (move.span ?? 0) >= 4))!;
    const trace = traceHuman(puzzle);
    const narrower = { ...trace, moves: trace.moves.map((move) => (move.technique === "count-n" ? { ...move, span: 3 } : move)) };
    expect(humanEffort(puzzle, trace)).toBeGreaterThan(humanEffort(puzzle, narrower));
  });
});
