import { describe, expect, it } from "vitest";
import normal from "../src/data/puzzles-normal.json";
import { longPlay, normalCdf } from "../src/game/long-play.ts";
import type { Puzzle } from "../src/game/types.ts";

const byId = (id: string) => (normal as Puzzle[]).find((p) => p.id === id)!;

describe("longPlay", () => {
  it("normal CDF is right at a few points", () => {
    expect(normalCdf(0)).toBeCloseTo(0.5, 6);
    expect(normalCdf(1.96)).toBeCloseTo(0.975, 3);
    expect(normalCdf(-1.96)).toBeCloseTo(0.025, 3);
  });

  it("a singles board is quick and rarely long", () => {
    const play = longPlay(byId("normal-1"));
    expect(play.minutes).toBeLessThan(1);
    expect(play.pLong).toBeLessThan(0.05);
  });

  it("level 33 (normal-41, 30〜40 min for three players) scores a high guess trap", () => {
    const slow = longPlay(byId("normal-41"));
    const sameSearch = longPlay(byId("normal-21"));
    expect(slow.guessTrap).toBeGreaterThan(sameSearch.guessTrap);
    expect(slow.pLong).toBeGreaterThan(0);
    expect(slow.pLong).toBeLessThan(1);
  });
});
