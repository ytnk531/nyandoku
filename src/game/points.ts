import scores from "../data/level-scores.json";
import { chapterOf } from "./catalog.ts";
import type { Chapter } from "./chapters.ts";
import { extraEntry } from "./extra-index.ts";
import { STARTING_LIVES } from "./tap.ts";

const TABLE = scores as Record<string, { difficulty?: number }>;

export const POINT_BASE = 10;
/**
 * The lives (shown as treats) still left when a board is first cleared are given to the cat, and
 * each pays this many points. Counted from the mistakes, not from the lives on screen: ここから続ける
 * refills the lives but keeps the mistakes, so running out and going on never pays more than
 * playing carefully. 2 keeps 今日の1問 at its best (33 + 6 = 39) under the ranking ceiling's daily
 * rise (POINTS_PER_DAY = 40 in firestore.rules, which only the owner can change).
 */
export const TREAT_POINTS = 2;

/** Treats left after this many mistakes: 3, 2, 1, then 0. */
export function treatsLeft(mistakes: number): number {
  if (!Number.isFinite(mistakes)) return 0;
  const spent = mistakes > 0 ? Math.ceil(mistakes) : 0;
  return Math.max(0, STARTING_LIVES - spent);
}

export function treatBonus(mistakes: number): number {
  return treatsLeft(mistakes) * TREAT_POINTS;
}

/** Stand-in mistakes for a clear whose mistakes are not known (old saves): no treats. */
export const UNKNOWN_MISTAKES = STARTING_LIVES;
/** Later chapters pay more. */
export const CHAPTER_BONUS: Record<Chapter, number> = { intro: 0, attack: 0, pair: 10, group: 20, extra: 10 };
/**
 * Harder levels pay more: points per measured difficulty above the floor of the easiest levels
 * (level-scores.json, from the simulated search time in src/game/search-time.ts). Difficulty runs
 * about 23–69, so this adds about 2–29: within a chapter the levels that take longer to find their
 * way through pay a few points more. It replaced a bonus by the old solver's tier, which paid
 * 12 more for "nested" levels that people solve the same way as the rest of their chapter.
 */
export const DIFFICULTY_FLOOR = 20;
export const POINTS_PER_DIFFICULTY = 0.6;
export const SIZE_STEP = 3;
/** Once per chapter, when its last level is cleared: a milestone worth several levels. */
export const CHAPTER_CLEAR_BONUS: Record<Chapter, number> = { intro: 30, attack: 50, pair: 150, group: 200, extra: 200 };
export const chapterBonusId = (chapter: Chapter) => `chapter-${chapter}`;

export function difficultyBonus(puzzleId: string): number {
  const difficulty = TABLE[puzzleId]?.difficulty ?? extraEntry(puzzleId)?.difficulty;
  return difficulty === undefined ? 0 : Math.max(0, Math.round((difficulty - DIFFICULTY_FLOOR) * POINTS_PER_DIFFICULTY));
}

/**
 * First clear only, with the treats left after `mistakes`. Replays and the staging unlock switch do
 * not call this. Points already earned stay as they were.
 */
export function awardFor(puzzle: { id: string; size: number }, mistakes: number): number {
  const sizeBonus = Math.max(0, puzzle.size - 6) * SIZE_STEP;
  const chapter = chapterOf(puzzle.id);
  return POINT_BASE + (chapter ? CHAPTER_BONUS[chapter] : 0) + difficultyBonus(puzzle.id) + sizeBonus + treatBonus(mistakes);
}
