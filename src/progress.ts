import { UNLOCK_ALL } from "./env.ts";
import { flushOutbox } from "./feedback/flush.ts";
import { CATALOG, metasFor, openLevelCount, type PuzzleMeta } from "./game/catalog.ts";
import { switchChoice, type SwitchChoice } from "./game/switch-target.ts";
import type { Difficulty, Puzzle } from "./game/types.ts";
import { logPlay, type PuzzleRef } from "./playlog.ts";
import { clearedPuzzleIds, isCleared, lastPlayedId, ratingFor, recordRating, stablePuzzleId, updateSave, type RatingValue, type SaveFile } from "./storage.ts";

export const DIFFICULTIES: readonly Difficulty[] = ["normal", "hard", "ultra"];

export type DifficultyProgress = {
  difficulty: Difficulty;
  levels: PuzzleMeta[];
  clearedIds: Set<string>;
  /** Levels 1..openCount can be played. */
  openCount: number;
  /** The level that "play this difficulty" starts: the first uncleared one. */
  choice: SwitchChoice;
};

/** Where a difficulty stands for this save. `solvedNow` counts a puzzle cleared this moment. */
export function progressFor(save: SaveFile, difficulty: Difficulty, solvedNow: string | null = null): DifficultyProgress {
  const levels = metasFor(difficulty);
  const all = clearedPuzzleIds(save);
  const clearedIds = new Set(levels.filter((meta) => all.has(meta.id) || meta.id === solvedNow).map((meta) => meta.id));
  const openCount = openLevelCount(levels.length, clearedIds.size, UNLOCK_ALL, save.progress.unlockFloor[difficulty] ?? 0);
  const choice = switchChoice({ metas: levels, clearedIds, openCount, lastPlayedId: lastPlayedId(save, difficulty) });
  return { difficulty, levels, clearedIds, openCount, choice };
}

export function metaById(id: string): PuzzleMeta | undefined {
  return CATALOG.find((meta) => meta.id === id);
}

/** True when the save lets this puzzle be opened (a typed or stale link may point past the lock). */
export function canOpen(save: SaveFile, meta: PuzzleMeta): boolean {
  return meta.level <= progressFor(save, meta.difficulty).openCount;
}

/**
 * The puzzle behind home's big button: the one played last while it is unfinished,
 * else the next uncleared level of that difficulty, else normal level 1 for a new player.
 */
export function continueTarget(save: SaveFile): { meta: PuzzleMeta; fresh: boolean } | null {
  const last = save.lastPuzzleId ? metaById(save.lastPuzzleId) : undefined;
  if (last && !isCleared(save, last.id) && canOpen(save, last)) return { meta: last, fresh: false };
  const difficulty = last?.difficulty ?? "normal";
  const choice = progressFor(save, difficulty).choice;
  const meta = choice.id ? metaById(choice.id) : undefined;
  if (meta) return { meta, fresh: !last };
  const first = metasFor("normal")[0];
  return first ? { meta: first, fresh: !last } : null;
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
