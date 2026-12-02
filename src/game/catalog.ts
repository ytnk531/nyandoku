import puzzles from "../data/puzzles.json";
import type { Difficulty, Puzzle } from "./types.ts";

export const PUZZLES = puzzles as Puzzle[];

export function puzzlesFor(difficulty: Difficulty): Puzzle[] {
  return PUZZLES.filter((puzzle) => puzzle.difficulty === difficulty).sort((a, b) => a.level - b.level);
}

export function puzzleById(id: string): Puzzle | undefined {
  return PUZZLES.find((puzzle) => puzzle.id === id);
}

export function nextPuzzle(puzzle: Puzzle): Puzzle | undefined {
  if (puzzle.level <= 0) return undefined;
  return puzzlesFor(puzzle.difficulty).find((item) => item.level === puzzle.level + 1);
}

/** First 10 levels are open. Each newly cleared level opens five more. */
export function unlockedCount(total: number, completed: number): number {
  const initial = Math.min(10, total);
  return Math.min(total, Math.max(initial, initial + 5 * completed));
}

export function counts(): Record<Difficulty, number> {
  return {
    normal: puzzlesFor("normal").length,
    hard: puzzlesFor("hard").length,
    ultra: puzzlesFor("ultra").length,
  };
}
