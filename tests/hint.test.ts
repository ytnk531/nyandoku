import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildHint } from "../src/game/hint.ts";
import type { CellUser, Puzzle } from "../src/game/types.ts";

const packs = (["normal", "hard", "ultra"] as const).flatMap(
  (mode) => JSON.parse(readFileSync(new URL(`../src/data/puzzles-${mode}.json`, import.meta.url), "utf8")) as Puzzle[],
);

function follow(puzzle: Puzzle, user: CellUser[]) {
  const kinds: string[] = [];
  for (let guard = 0; guard < puzzle.size * puzzle.size * 2; guard += 1) {
    const hint = buildHint(puzzle, user);
    if (!hint) break;
    kinds.push(hint.kind);
    for (const index of hint.targets) user[index] = hint.becomes === "empty" ? "empty" : hint.becomes;
  }
  return kinds;
}

describe("hints", () => {
  // Walks every board (1000 with 番外): give it room on a busy machine.
  it("lead every puzzle to the end with the human techniques alone", { timeout: 60_000 }, () => {
    for (const puzzle of packs) {
      const user: CellUser[] = Array(puzzle.size * puzzle.size).fill("empty");
      const kinds = follow(puzzle, user);
      const cats = user.flatMap((cell, index) => (cell === "cat" ? [index] : []));
      const expected = puzzle.solution.map((col, row) => row * puzzle.size + col).filter((index) => !puzzle.givens.includes(index));
      expect(cats.sort((a, b) => a - b), puzzle.id).toEqual(expected.sort((a, b) => a - b));
      expect(kinds.every((kind) => kind === "move"), puzzle.id).toBe(true);
    }
  });

  it("point at the colors and lines behind the move and keep the answer for step 2", () => {
    const puzzle = packs.find((p) => p.id.startsWith("normal") && p.size >= 8)!;
    const hint = buildHint(puzzle, Array(puzzle.size * puzzle.size).fill("empty"))!;
    expect(hint.focus.length).toBeGreaterThan(hint.targets.length);
    for (const target of hint.targets) expect(hint.focus).toContain(target);
    expect(hint.look).not.toBe(hint.show);
  });

  it("name the technique after the reason, in the same words as 手筋集", () => {
    const puzzle = packs.find((p) => p.id === "normal-6")!;
    const hint = buildHint(puzzle, Array(puzzle.size * puzzle.size).fill("empty"))!;
    expect(hint.technique).toBe("lock");
    expect(hint.show.endsWith("（1列そろい）")).toBe(true);
  });

  it("name each color with its board letter when the player shows letters", () => {
    const puzzle = packs.find((p) => p.id === "normal-6")!;
    const empty = Array(puzzle.size * puzzle.size).fill("empty");
    const plain = buildHint(puzzle, empty)!;
    const lettered = buildHint(puzzle, empty, { letters: true })!;
    expect(`${plain.look}${plain.show}`).not.toMatch(/（[A-K]）/);
    expect(`${lettered.look}${lettered.show}`).toMatch(/[^（]+（[A-K]）/);
    expect(lettered.targets).toEqual(plain.targets);
  });

  it("prefer a move near the cell the player touched last", () => {
    let differs = 0;
    for (const puzzle of packs.slice(0, 30)) {
      const user: CellUser[] = Array(puzzle.size * puzzle.size).fill("empty");
      const far = (cells: number[], near: number) =>
        Math.min(...cells.map((cell) => Math.max(Math.abs(Math.floor(cell / puzzle.size) - Math.floor(near / puzzle.size)), Math.abs((cell % puzzle.size) - (near % puzzle.size)))));
      const plain = buildHint(puzzle, user)!;
      for (const near of [0, puzzle.size * puzzle.size - 1]) {
        const hint = buildHint(puzzle, user, { near })!;
        expect(hint.technique, puzzle.id).toBe(plain.technique);
        expect(hint.targets.length > 0).toBe(true);
        if (plain.becomes === hint.becomes) expect(far(hint.targets, near), puzzle.id).toBeLessThanOrEqual(far(plain.targets, near));
        if (hint.targets[0] !== plain.targets[0]) differs += 1;
      }
    }
    expect(differs).toBeGreaterThan(0);
  });

  it("fix mistakes first", () => {
    const puzzle = packs[0]!;
    const size = puzzle.size;
    const solution = puzzle.solution.map((col, row) => row * size + col);
    const user: CellUser[] = Array(size * size).fill("empty");
    const free = solution.find((index) => !puzzle.givens.includes(index))!;
    user[free] = "mark";
    expect(buildHint(puzzle, user)).toMatchObject({ kind: "wrong-mark", targets: [free], becomes: "empty" });
    const wrong = Array.from({ length: size * size }, (_, i) => i).find((i) => !solution.includes(i))!;
    user[wrong] = "cat";
    expect(buildHint(puzzle, user)).toMatchObject({ kind: "wrong-cat", targets: [wrong] });
    expect(follow(puzzle, user).slice(0, 2)).toEqual(["wrong-cat", "wrong-mark"]);
  });
});
