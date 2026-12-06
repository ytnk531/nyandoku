import type { Difficulty } from "./types.ts";
import type { Tier } from "./rate.ts";

/** 50 puzzles per difficulty, counted by the older deduce.ts tier. Written by scripts/gen/build-human.ts. */
export type Quota = {
  difficulty: Difficulty;
  size: number;
  givens: number;
  tier: Exclude<Tier, "unsolved">;
  count: number;
};

export const QUOTAS: Quota[] = [
  { difficulty: "hard", size: 10, givens: 0, tier: "contra", count: 5 },
  { difficulty: "hard", size: 10, givens: 0, tier: "nested", count: 1 },
  { difficulty: "hard", size: 11, givens: 0, tier: "contra", count: 1 },
  { difficulty: "hard", size: 11, givens: 0, tier: "nested", count: 1 },
  { difficulty: "hard", size: 11, givens: 1, tier: "contra", count: 12 },
  { difficulty: "hard", size: 11, givens: 1, tier: "lock", count: 1 },
  { difficulty: "hard", size: 11, givens: 1, tier: "nested", count: 3 },
  { difficulty: "hard", size: 8, givens: 1, tier: "lock", count: 4 },
  { difficulty: "hard", size: 9, givens: 0, tier: "contra", count: 9 },
  { difficulty: "hard", size: 9, givens: 1, tier: "contra", count: 13 },
  { difficulty: "normal", size: 10, givens: 0, tier: "contra", count: 2 },
  { difficulty: "normal", size: 11, givens: 1, tier: "contra", count: 1 },
  { difficulty: "normal", size: 6, givens: 1, tier: "singles", count: 5 },
  { difficulty: "normal", size: 8, givens: 1, tier: "contra", count: 22 },
  { difficulty: "normal", size: 9, givens: 0, tier: "contra", count: 4 },
  { difficulty: "normal", size: 9, givens: 0, tier: "nested", count: 1 },
  { difficulty: "normal", size: 9, givens: 1, tier: "contra", count: 15 },
  { difficulty: "ultra", size: 10, givens: 0, tier: "nested", count: 7 },
  { difficulty: "ultra", size: 11, givens: 0, tier: "contra", count: 9 },
  { difficulty: "ultra", size: 11, givens: 0, tier: "nested", count: 29 },
  { difficulty: "ultra", size: 11, givens: 0, tier: "singles", count: 5 },
];

export function quotaTotal(): number {
  return QUOTAS.reduce((sum, quota) => sum + quota.count, 0);
}
