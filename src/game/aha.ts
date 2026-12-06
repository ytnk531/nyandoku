import { breakthroughAt, HUMAN_LABEL, HUMAN_TIER } from "./human.ts";
import type { CellUser, Puzzle } from "./types.ts";

export type Aha = { label: string };

/**
 * A ひらめき: the player put a right cat where singles and 1列そろい had run out, so they found
 * a 色ふさぎ, a count, or something harder first. `user` is the board before this cat.
 * The player's × are not used: finding them was part of the work.
 */
export function ahaFor(puzzle: Puzzle, user: readonly CellUser[], cell: number): Aha | null {
  if (puzzle.solution[Math.floor(cell / puzzle.size)] !== cell % puzzle.size) return null;
  const cats = new Set(puzzle.givens);
  user.forEach((value, index) => {
    if (value === "cat" && puzzle.solution[Math.floor(index / puzzle.size)] === index % puzzle.size) cats.add(index);
  });
  if (cats.has(cell)) return null;
  const needed = breakthroughAt(puzzle, [...cats]);
  if (needed === null) return null;
  if (needed === "trial") return { label: "" };
  if (HUMAN_TIER[needed] < HUMAN_TIER.attack) return null;
  return { label: HUMAN_LABEL[needed] };
}
