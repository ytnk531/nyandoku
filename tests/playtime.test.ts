import { describe, expect, it } from "vitest";
import { ladderFlags, simulate, type LevelRow } from "../src/game/playtime.ts";

const flat = (n: number, seconds: number, effort: number): LevelRow[] =>
  Array.from({ length: n }, (_, i) => ({ id: `l${i}`, chapter: "pair", seconds, effort, size: 9 }));

describe("ladderFlags", () => {
  it("flags a level far above the three before it", () => {
    const rows = [...flat(3, 300, 6), { id: "big", chapter: "pair" as const, seconds: 700, effort: 20, size: 9 }];
    expect(ladderFlags(rows).some((f) => f.kind === "spike" && f.id === "big")).toBe(true);
  });

  it("flags a long climb with no easier level", () => {
    const rows = Array.from({ length: 10 }, (_, i): LevelRow => ({ id: `c${i}`, chapter: "pair", seconds: 300 + i * 20, effort: 6 + i, size: 9 }));
    expect(ladderFlags(rows).filter((f) => f.kind === "no-rest")).toHaveLength(1);
  });
});

describe("simulate", () => {
  it("keeps more players when a game over keeps the board", () => {
    const rows = Array.from({ length: 40 }, (_, i): LevelRow => ({ id: `s${i}`, chapter: "pair", seconds: 240 + i * 15, effort: 5 + i * 0.5, size: 9 }));
    const wipe = simulate(rows, { players: 1500, wipeOnGameOver: true });
    const keep = simulate(rows, { players: 1500, wipeOnGameOver: false });
    expect(keep.minutesPerPlayer).toBeGreaterThan(wipe.minutesPerPlayer);
    expect(wipe.reach[0]).toBe(1);
  });
});
