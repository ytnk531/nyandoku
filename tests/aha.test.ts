import { describe, expect, it } from "vitest";
import normalPack from "../src/data/puzzles-normal.json";
import { ahaFor } from "../src/game/aha.ts";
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
