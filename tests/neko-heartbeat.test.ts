import { describe, expect, it } from "vitest";
import { experienceOf } from "../src/game/experience.ts";
import type { HumanMove, HumanTrace } from "../src/game/human.ts";
import type { Puzzle } from "../src/game/types.ts";

const board = { size: 8, regions: Array(64).fill(0), givens: [], solution: [], id: "t", difficulty: "normal", level: 1 } as Puzzle;
const cat: HumanMove = { technique: "single", cats: [0], marks: [], options: 1 };
const count = (options = 1): HumanMove => ({ technique: "count-2", cats: [], marks: [1], options, span: 2 });
const attack: HumanMove = { technique: "attack", cats: [], marks: [1], options: 3 };
const trial: HumanMove = { technique: "short-trial", cats: [], marks: [1], options: 1, chain: 1 };
const trace = (...moves: HumanMove[]): HumanTrace => ({ moves, solved: true, stuck: false });
const run = (n: number) => Array.from({ length: n }, () => cat);

describe("ねこ心拍 (remembered fun)", () => {
  it("rates a solve with a hard-won cat above one of singles only", () => {
    const flat = experienceOf(board, trace(...run(8)));
    const aha = experienceOf(board, trace(...run(3), count(), ...run(5)));
    expect(aha.ahas).toBe(1);
    expect(aha.fun).toBeGreaterThan(flat.fun);
  });

  it("remembers the end: the same find late in the solve beats it at the start", () => {
    const early = experienceOf(board, trace(count(), ...run(8)));
    const late = experienceOf(board, trace(...run(6), count(), ...run(2)));
    expect(late.fun).toBeGreaterThan(early.fun);
  });

  it("turns a hunt past the player's patience into frustration", () => {
    const fair = experienceOf(board, trace(...run(2), count(), count(), ...run(4)));
    const drought = experienceOf(board, trace(...run(2), ...Array.from({ length: 8 }, () => count()), ...run(4)));
    expect(drought.trough).toBeGreaterThan(0);
    expect(drought.fun).toBeLessThan(fair.fun);
  });

  it("dislikes guessing even when it is quick", () => {
    const reasoned = experienceOf(board, trace(...run(3), count(), ...run(5)));
    const guessed = experienceOf(board, trace(...run(3), count(), trial, ...run(5)));
    expect(guessed.fun).toBeLessThan(reasoned.fun);
  });

  it("finds a move easier when several are on the board", () => {
    const hidden = experienceOf(board, trace(...run(3), attack, count(1), ...run(4)));
    const plain = experienceOf(board, trace(...run(3), attack, count(4), ...run(4)));
    expect(hidden.longestHunt).toBeGreaterThan(plain.longestHunt);
  });
});

describe("boards rebuilt for fun", () => {
  it("keep every alias pointing at a puzzle in the catalog, so old clears still count", async () => {
    const { readFileSync } = await import("node:fs");
    const aliases = JSON.parse(readFileSync(new URL("../src/data/puzzle-aliases.json", import.meta.url), "utf8")) as Record<string, string>;
    const index = JSON.parse(readFileSync(new URL("../src/data/catalog-index.json", import.meta.url), "utf8")) as { hash: string }[];
    const current = new Set(index.map((meta) => meta.hash));
    for (const [from, to] of Object.entries(aliases)) {
      expect(current.has(to), `alias of ${from.slice(0, 20)}…`).toBe(true);
      expect(current.has(from)).toBe(false);
    }
  });
});
