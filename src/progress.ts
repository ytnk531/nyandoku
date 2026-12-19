import { UNLOCK_ALL } from "./env.ts";
import { flushOutbox } from "./feedback/flush.ts";
import { CATALOG, CHAPTERS, LADDER_METAS, metasForChapter, openLevelCount, type PuzzleMeta } from "./game/catalog.ts";
import type { Chapter } from "./game/chapters.ts";
import { dailyPool, pickSource } from "./game/daily.ts";
import { switchChoice, type SwitchChoice } from "./game/switch-target.ts";
import type { Puzzle } from "./game/types.ts";
import { logPlay, type PuzzleRef } from "./playlog.ts";
import { clearedPuzzleIds, isCleared, ratingFor, recordRating, stablePuzzleId, updateSave, type RatingValue, type SaveFile } from "./storage.ts";

export { CHAPTERS };

export type ChapterProgress = {
  chapter: Chapter;
  levels: PuzzleMeta[];
  clearedIds: Set<string>;
  /** Ladder steps 1..openSteps can be played (cleared levels can always be replayed). */
  openSteps: number;
  /** The level that "play this chapter" starts: the first uncleared one. */
  choice: SwitchChoice;
};

/**
 * How far up the ladder the save may play: the first 10 steps, 10 more for every 10 clears
 * anywhere, and never less than what the save had open before the ladder (ladderFloor).
 * `solvedNow` counts a puzzle cleared this moment.
 */
export function openSteps(save: SaveFile, solvedNow: string | null = null): number {
  const cleared = clearedPuzzleIds(save);
  if (solvedNow) cleared.add(solvedNow);
  return openLevelCount(LADDER_METAS.length, cleared.size, UNLOCK_ALL, save.progress.ladderFloor ?? 0);
}

/** Levels a first clear of `puzzleId` opens, whether or not the save has recorded it yet. */
export function opensOnClear(save: SaveFile, puzzleId: string): number {
  const others = clearedPuzzleIds(save);
  others.delete(puzzleId);
  const total = LADDER_METAS.length;
  const floor = save.progress.ladderFloor ?? 0;
  return openLevelCount(total, others.size + 1, UNLOCK_ALL, floor) - openLevelCount(total, others.size, UNLOCK_ALL, floor);
}

/** Where a chapter stands for this save. */
export function progressFor(save: SaveFile, chapter: Chapter, solvedNow: string | null = null): ChapterProgress {
  const levels = metasForChapter(chapter);
  const all = clearedPuzzleIds(save);
  const clearedIds = new Set(levels.filter((meta) => all.has(meta.id) || meta.id === solvedNow).map((meta) => meta.id));
  const open = openSteps(save, solvedNow);
  const choice = switchChoice({ metas: levels, clearedIds, openSteps: open, lastPlayedId: save.lastPuzzleId });
  return { chapter, levels, clearedIds, openSteps: open, choice };
}

export function metaById(id: string): PuzzleMeta | undefined {
  return CATALOG.find((meta) => meta.id === id);
}

/** True when the save lets this puzzle be opened (a typed or stale link may point past the lock). */
export function canOpen(save: SaveFile, meta: PuzzleMeta): boolean {
  return meta.step <= openSteps(save) || isCleared(save, meta.id);
}

/**
 * The puzzle behind home's big button: the one played last while it is unfinished, else the
 * next open uncleared level up the ladder from it, else the first open uncleared level, else
 * level 1 for a new player.
 */
export function continueTarget(save: SaveFile): { meta: PuzzleMeta; fresh: boolean } | null {
  const last = save.lastPuzzleId ? metaById(save.lastPuzzleId) : undefined;
  // A puzzle taken off the ladder (step 0, catalog OFF_LADDER) is not resumed: go on up the ladder.
  // A 番外 board the rounds left out (loops.ts) is, while its board is half done: it was a level then.
  const resumable = last && (last.step > 0 || (last.chapter === "extra" && save.games[last.id] !== undefined));
  if (last && resumable && !isCleared(save, last.id) && canOpen(save, last)) return { meta: last, fresh: false };
  const open = openSteps(save);
  const cleared = clearedPuzzleIds(save);
  const playable = LADDER_METAS.filter((meta) => meta.step <= open && !cleared.has(meta.id));
  const ahead = last && last.step > 0 ? playable.find((meta) => meta.step > last.step) : undefined;
  const meta = ahead ?? playable[0] ?? last ?? LADDER_METAS[0];
  return meta ? { meta, fresh: !last } : null;
}

export function playRef(puzzle: Pick<Puzzle, "id" | "difficulty" | "level" | "size">): PuzzleRef {
  return { id: puzzle.id, difficulty: puzzle.difficulty, level: puzzle.level, size: puzzle.size, stableId: stablePuzzleId(puzzle.id) };
}

export function saveRating(
  puzzleId: string,
  patch: { rating?: RatingValue; reasons?: string[]; text?: string },
  solveMs: number | null,
  mistakeCount: number | null,
  onSaved: () => void,
) {
  if (patch.rating) {
    const meta = metaById(puzzleId);
    if (meta) logPlay(playRef(meta), "a", patch.rating);
  }
  updateSave((file) => {
    const current = ratingFor(file, puzzleId);
    const rating = patch.rating ?? current?.rating;
    if (!rating) return;
    recordRating(file, puzzleId, {
      rating,
      reasons: patch.reasons ?? current?.reasons ?? [],
      text: patch.text ?? current?.text ?? "",
      solveMs,
      mistakes: mistakeCount,
    });
  });
  onSaved();
  void flushOutbox();
}

export function shop(run: (file: SaveFile) => boolean, onSaved: () => void): boolean {
  let ok = false;
  updateSave((file) => {
    ok = run(file);
  });
  onSaved();
  return ok;
}

/** The ladder level today's puzzle is made from: fixed once opened, else picked for the day. */
export function dailySourceId(save: SaveFile, day: string): string | null {
  const fixed = save.daily[day]?.source;
  if (fixed && metaById(fixed)) return fixed;
  const cleared = clearedPuzzleIds(save);
  const clearedSteps = LADDER_METAS.filter((meta) => cleared.has(meta.id)).map((meta) => ({ id: meta.id, step: meta.step }));
  const first = LADDER_METAS.slice(0, 5).map((meta) => meta.id);
  return pickSource(day, dailyPool(clearedSteps, first));
}

/**
 * Clears still needed before the ladder opens more levels, or null when nothing is left to
 * open. A visible goal close at hand keeps people going (the goal-gradient effect), and the
 * long chapters otherwise give no sense of distance.
 */
export function clearsToNextUnlock(save: SaveFile): number | null {
  const total = LADDER_METAS.length;
  const done = clearedPuzzleIds(save).size;
  const open = openSteps(save);
  if (open >= total) return null;
  for (let more = 1; more <= 10; more += 1) {
    if (openLevelCount(total, done + more, UNLOCK_ALL, save.progress.ladderFloor ?? 0) > open) return more;
  }
  return null;
}

/** Where the puzzle's chapter stands once `puzzleId` counts as cleared: levels left to clear in it, of how many. */
export function chapterStanding(save: SaveFile, puzzleId: string): { chapter: Chapter; left: number; total: number } | null {
  const meta = metaById(puzzleId);
  if (!meta) return null;
  const { levels, clearedIds } = progressFor(save, meta.chapter, puzzleId);
  return { chapter: meta.chapter, left: levels.length - clearedIds.size, total: levels.length };
}

/** Within this many levels of a chapter's end, the clear screen counts down to it. */
export const CHAPTER_COUNTDOWN = 5;
