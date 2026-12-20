import { describe, expect, it } from "vitest";
import { LADDER } from "../src/game/catalog.ts";
import { extraEntry } from "../src/game/extra-index.ts";
import scores from "../src/data/level-scores.json";
import { awardFor, difficultyBonus, TREAT_POINTS, treatBonus, treatsLeft } from "../src/game/points.ts";

const levelTable = scores as Record<string, { difficulty: number; tier: string }>;
// 番外 boards keep their difficulty in extra-index.ts.
const table = new Proxy(levelTable, { get: (target, id: string) => target[id] ?? (extraEntry(id) ? { difficulty: extraEntry(id)!.difficulty, tier: "contra" } : undefined) });
const rows = LADDER as { id: string; chapter: string }[];

describe("points follow measured difficulty", () => {
  it("pays more for a harder level of the same size in the same chapter", () => {
    for (const chapter of ["attack", "pair", "group", "extra"]) {
      const levels = rows.filter((row) => row.chapter === chapter).map((row) => row.id);
      const sorted = [...levels].sort((a, b) => table[a]!.difficulty - table[b]!.difficulty);
      for (let i = 1; i < sorted.length; i += 1) expect(difficultyBonus(sorted[i]!)).toBeGreaterThanOrEqual(difficultyBonus(sorted[i - 1]!));
    }
  });

  it("no longer pays the old solver's tier: equal difficulty, equal bonus", () => {
    const group = rows.filter((row) => row.chapter === "group").map((row) => row.id);
    const nested = group.find((id) => table[id]!.tier === "nested")!;
    const contra = group.find((id) => table[id]!.tier === "contra" && table[id]!.difficulty === table[nested]!.difficulty);
    if (contra) expect(difficultyBonus(contra)).toBe(difficultyBonus(nested));
    expect(difficultyBonus("no-such-level")).toBe(0);
  });

  it("gives level 1 a little over the base, and 2 more for each treat left", () => {
    const first = { id: rows[0]!.id, size: 6 };
    expect(awardFor(first, 3)).toBeGreaterThan(10);
    expect(awardFor(first, 3)).toBeLessThan(15);
    expect(awardFor(first, 0) - awardFor(first, 3)).toBe(3 * TREAT_POINTS);
    expect(awardFor(first, 1) - awardFor(first, 3)).toBe(2 * TREAT_POINTS);
    expect(awardFor(first, 2) - awardFor(first, 3)).toBe(TREAT_POINTS);
  });
});

describe("treats left", () => {
  it("count down with the mistakes and never go below zero", () => {
    expect([0, 1, 2, 3, 4, 9].map(treatsLeft)).toEqual([3, 2, 1, 0, 0, 0]);
  });

  it("are not raised by odd numbers", () => {
    expect(treatsLeft(-2)).toBe(3);
    expect(treatsLeft(Number.NaN)).toBe(0);
    expect(treatsLeft(1.2)).toBe(1);
    expect(treatBonus(Number.POSITIVE_INFINITY)).toBe(0);
  });
});
