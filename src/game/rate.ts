import { tracePuzzle } from "./deduce.ts";
import type { Puzzle } from "./types.ts";

export type Tier = "singles" | "lock" | "contra" | "nested" | "unsolved";

export const TIER_RANK: Record<Tier, number> = {
  singles: 0,
  lock: 1,
  contra: 2,
  nested: 3,
  unsolved: 4,
};

export type Rating = {
  tier: Tier;
  steps: number;
  solved: boolean;
};

/** Stop at the shallowest technique set that finishes the board. */
export function ratePuzzle(puzzle: Puzzle): Rating {
  const singles = tracePuzzle(puzzle, { locks: false, contradiction: false });
  if (singles.solved) return { tier: "singles", steps: singles.steps.length, solved: true };
  const locks = tracePuzzle(puzzle, { locks: true, contradiction: false });
  if (locks.solved) return { tier: "lock", steps: locks.steps.length, solved: true };
  const once = tracePuzzle(puzzle, { locks: true, contradiction: true, depth: 1 });
  if (once.solved) return { tier: "contra", steps: once.steps.length, solved: true };
  const twice = tracePuzzle(puzzle, { locks: true, contradiction: true, depth: 2 });
  if (twice.solved) return { tier: "nested", steps: twice.steps.length, solved: true };
  return { tier: "unsolved", steps: twice.steps.length, solved: false };
}
