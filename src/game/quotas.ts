import type { Difficulty } from "./types.ts";
import type { Tier } from "./rate.ts";

/** 1000 puzzles in the original 50:125:136 ratio, with the same stage mix. */
export type Quota = {
  difficulty: Difficulty;
  size: number;
  givens: number;
  tier: Exclude<Tier, "unsolved">;
  count: number;
};

export const QUOTAS: Quota[] = [
  { difficulty: "normal", size: 6, givens: 1, tier: "singles", count: 48 },
  { difficulty: "normal", size: 7, givens: 1, tier: "singles", count: 113 },
  { difficulty: "hard", size: 8, givens: 1, tier: "lock", count: 10 },
  { difficulty: "hard", size: 8, givens: 1, tier: "contra", count: 22 },
  { difficulty: "hard", size: 9, givens: 1, tier: "lock", count: 26 },
  { difficulty: "hard", size: 9, givens: 1, tier: "contra", count: 38 },
  { difficulty: "hard", size: 11, givens: 1, tier: "lock", count: 87 },
  { difficulty: "hard", size: 11, givens: 1, tier: "contra", count: 219 },
  { difficulty: "ultra", size: 9, givens: 0, tier: "lock", count: 16 },
  { difficulty: "ultra", size: 9, givens: 0, tier: "contra", count: 32 },
  { difficulty: "ultra", size: 10, givens: 0, tier: "lock", count: 3 },
  { difficulty: "ultra", size: 10, givens: 0, tier: "contra", count: 70 },
  { difficulty: "ultra", size: 10, givens: 0, tier: "nested", count: 7 },
  { difficulty: "ultra", size: 11, givens: 0, tier: "singles", count: 16 },
  { difficulty: "ultra", size: 11, givens: 0, tier: "lock", count: 61 },
  { difficulty: "ultra", size: 11, givens: 0, tier: "contra", count: 177 },
  { difficulty: "ultra", size: 11, givens: 0, tier: "nested", count: 55 },
];

export function quotaTotal(): number {
  return QUOTAS.reduce((sum, quota) => sum + quota.count, 0);
}
