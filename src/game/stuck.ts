import type { Puzzle } from "./types.ts";

/**
 * Players who stop clearing without finishing a level are the ones who leave (Roohi et al.
 * 2020: churn tracks difficulty most for players who quit without a clear). When a player has
 * placed no new right cat for this long, the hint button offers itself. Bigger boards get more
 * room: a hard finding on an 11×11 board can take minutes on its own.
 */
export function stuckAfterMs(size: number): number {
  return (90 + 15 * size) * 1000;
}

/** Cats on the board that are where the solution has them. */
export function rightCatCount(puzzle: Pick<Puzzle, "size" | "solution">, cats: readonly number[]): number {
  return cats.filter((cell) => puzzle.solution[Math.floor(cell / puzzle.size)] === cell % puzzle.size).length;
}
