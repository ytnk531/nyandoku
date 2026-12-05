import scores from "../data/level-scores.json";
import type { Difficulty } from "./types.ts";
import type { Tier } from "./rate.ts";

const TABLE = scores as Record<string, { tier?: Tier }>;

export const POINT_BASE = 10;
export const CLEAN_BONUS = 5;
export const MODE_BONUS: Record<Difficulty, number> = { normal: 0, hard: 10, ultra: 20 };
export const TIER_BONUS: Record<Tier, number> = { singles: 0, lock: 8, contra: 16, nested: 28, unsolved: 0 };
export const SIZE_STEP = 3;

export function tierOf(puzzleId: string): Tier {
  return TABLE[puzzleId]?.tier ?? "singles";
}

/** First clear only. Replays and the staging unlock switch do not call this. */
export function awardFor(puzzle: { id: string; difficulty: Difficulty; size: number }, clean: boolean, tier: Tier = tierOf(puzzle.id)): number {
  const sizeBonus = Math.max(0, puzzle.size - 6) * SIZE_STEP;
  return POINT_BASE + MODE_BONUS[puzzle.difficulty] + TIER_BONUS[tier] + sizeBonus + (clean ? CLEAN_BONUS : 0);
}
