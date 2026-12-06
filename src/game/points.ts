import scores from "../data/level-scores.json";
import { chapterOf } from "./catalog.ts";
import type { Chapter } from "./chapters.ts";
import type { Tier } from "./rate.ts";

const TABLE = scores as Record<string, { tier?: Tier }>;

export const POINT_BASE = 10;
export const CLEAN_BONUS = 5;
/** Later chapters pay more. */
export const CHAPTER_BONUS: Record<Chapter, number> = { intro: 0, attack: 0, pair: 10, group: 20 };
export const TIER_BONUS: Record<Tier, number> = { singles: 0, lock: 8, contra: 16, nested: 28, unsolved: 0 };
export const SIZE_STEP = 3;
/** Once per chapter, when its last level is cleared: a milestone worth several levels. */
export const CHAPTER_CLEAR_BONUS: Record<Chapter, number> = { intro: 30, attack: 50, pair: 150, group: 200 };
export const chapterBonusId = (chapter: Chapter) => `chapter-${chapter}`;

export function tierOf(puzzleId: string): Tier {
  return TABLE[puzzleId]?.tier ?? "singles";
}

/** First clear only. Replays and the staging unlock switch do not call this. */
export function awardFor(puzzle: { id: string; size: number }, clean: boolean, tier: Tier = tierOf(puzzle.id)): number {
  const sizeBonus = Math.max(0, puzzle.size - 6) * SIZE_STEP;
  const chapter = chapterOf(puzzle.id);
  return POINT_BASE + (chapter ? CHAPTER_BONUS[chapter] : 0) + TIER_BONUS[tier] + sizeBonus + (clean ? CLEAN_BONUS : 0);
}
