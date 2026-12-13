import { describe, expect, it } from "vitest";
import normalPack from "../src/data/puzzles-normal.json";
import { ahaFor, markAhaFor } from "../src/game/aha.ts";
import { breakthroughAt, deductionsAt } from "../src/game/human.ts";
import type { CellUser, Puzzle } from "../src/game/types.ts";

const byId = new Map((normalPack as Puzzle[]).map((puzzle) => [puzzle.id, puzzle]));
const empty = (puzzle: Puzzle): CellUser[] => Array.from({ length: puzzle.size * puzzle.size }, () => "empty");
const answer = (puzzle: Puzzle, row: number) => row * puzzle.size + puzzle.solution[row]!;
const firstFree = (puzzle: Puzzle) => [...Array(puzzle.size).keys()].map((row) => answer(puzzle, row)).find((cell) => !puzzle.givens.includes(cell))!;

describe("ひらめき", () => {
  it("is quiet when singles still lead somewhere", () => {
    const puzzle = byId.get("normal-1")!;
    expect(ahaFor(puzzle, empty(puzzle), firstFree(puzzle))).toBeNull();
  });

  it("names the technique when the board needed a 色ふさぎ before any cat", () => {
    const puzzle = byId.get("normal-6")!;
    expect(ahaFor(puzzle, empty(puzzle), firstFree(puzzle))).toEqual({ label: "色ふさぎ" });
  });

  it("never fires for a wrong cat", () => {
    const puzzle = byId.get("normal-6")!;
    const right = firstFree(puzzle);
    const wrong = right % puzzle.size === 0 ? right + 1 : right - 1;
    expect(ahaFor(puzzle, empty(puzzle), wrong)).toBeNull();
  });
});

describe("ひらめき on ×", () => {
  const puzzle = byId.get("normal-6")!;
  const isAnswer = (cell: number) => puzzle.solution[Math.floor(cell / puzzle.size)] === cell % puzzle.size;
  const givens = () => {
    const user = empty(puzzle);
    for (const given of puzzle.givens) user[given] = "cat";
    return user;
  };
  const start = givens();
  const { easy, hard } = deductionsAt(puzzle, puzzle.givens, []);
  const deduced = hard.flatMap((move) => move.marks).find((cell) => !easy.has(cell) && markAhaFor(puzzle, start, [cell]) !== null)!;

  it("fires on an × that only a 色ふさぎ or a count rules out and that opens the way to a cat", () => {
    expect(deduced).toBeDefined();
    const found = markAhaFor(puzzle, start, [deduced]);
    expect(found?.cell).toBe(deduced);
    expect(found?.covers).toContain(deduced);
  });

  it("stays quiet for a 色ふさぎ that does not open the way to a cat yet", () => {
    const step = hard.flatMap((move) => move.marks).find((cell) => !easy.has(cell) && markAhaFor(puzzle, start, [cell]) === null);
    expect(step).toBeDefined();
  });

  it("stays quiet for a lucky guess no technique gives yet", () => {
    const ruled = new Set([...easy, ...hard.flatMap((move) => move.marks)]);
    const guess = [...Array(puzzle.size * puzzle.size).keys()].find((cell) => !isAnswer(cell) && !ruled.has(cell) && start[cell] === "empty");
    expect(guess).toBeDefined();
    expect(markAhaFor(puzzle, start, [guess!])).toBeNull();
  });

  it("stays quiet for an × on the answer, and for the rest of a reasoning already shown", () => {
    expect(markAhaFor(puzzle, start, [firstFree(puzzle)])).toBeNull();
    const found = markAhaFor(puzzle, start, [deduced])!;
    const after = start.slice();
    after[deduced] = "mark";
    for (const cell of found.covers.filter((cell) => cell !== deduced)) {
      expect(markAhaFor(puzzle, after, [cell], new Set(found.covers))).toBeNull();
    }
  });

  it("gives the cat no ひらめき once the ×s written down lead to it", () => {
    // Write down every × reasoning gives until a cat is a single; that cat is follow-through.
    const user = givens();
    for (let guard = 0; guard < 50; guard += 1) {
      const cats = user.flatMap((value, cell) => (value === "cat" ? [cell] : []));
      const marks = user.flatMap((value, cell) => (value === "mark" ? [cell] : []));
      if (breakthroughAt(puzzle, cats, marks) === "single") break;
      const step = deductionsAt(puzzle, cats, marks);
      for (const cell of [...step.easy, ...step.hard.flatMap((move) => move.marks)]) if (user[cell] === "empty") user[cell] = "mark";
    }
    const cats = user.flatMap((value, cell) => (value === "cat" ? [cell] : []));
    const marks = user.flatMap((value, cell) => (value === "mark" ? [cell] : []));
    expect(breakthroughAt(puzzle, cats, marks)).toBe("single");
    const next = [...Array(puzzle.size).keys()].map((row) => answer(puzzle, row)).find((cell) => user[cell] !== "cat")!;
    expect(ahaFor(puzzle, user, next)).toBeNull();
  });
});
