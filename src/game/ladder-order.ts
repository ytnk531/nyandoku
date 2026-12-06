import { chapterForKey, CHAPTERS, type Chapter } from "./chapters.ts";
import { humanLoad, scoreHuman } from "./human-score.ts";
import { traceHuman } from "./human.ts";
import type { Difficulty, Puzzle } from "./types.ts";

/** A bigger board takes longer to scan for the same findings. */
export const SIZE_WEIGHT = 0.6;

export type LadderRow = { id: string; chapter: Chapter; effort: number; difficulty: number };

const ORDER: Record<Difficulty, number> = { normal: 0, hard: 1, ultra: 2 };

/**
 * Lays every puzzle out as one ladder, cut into chapters by the technique a puzzle is built
 * around. Inside a chapter, puzzles go by how much searching they take (humanLoad, plus a
 * little for a bigger board), so a chapter starts with a few findings and builds up.
 * scripts/build-ladder.ts writes the result to src/data/ladder.json.
 */
export function orderLadder(puzzles: readonly Puzzle[]): LadderRow[] {
  const rows = puzzles.map((puzzle) => {
    const trace = traceHuman(puzzle);
    const scores = scoreHuman(puzzle, trace);
    if (!scores.solved || scores.key === null) throw new Error(`${puzzle.id} does not solve with human techniques`);
    return {
      id: puzzle.id,
      chapter: chapterForKey(scores.key),
      effort: humanLoad(trace) + SIZE_WEIGHT * (puzzle.size - 8),
      difficulty: scores.difficulty,
      origin: ORDER[puzzle.difficulty] * 1000 + puzzle.level,
    };
  });
  rows.sort((a, b) => CHAPTERS.indexOf(a.chapter) - CHAPTERS.indexOf(b.chapter) || a.effort - b.effort || a.difficulty - b.difficulty || a.origin - b.origin);
  return rows.map(({ id, chapter, effort, difficulty }) => ({ id, chapter, effort, difficulty }));
}
