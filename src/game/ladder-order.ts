import { chapterForKey, CHAPTERS, type Chapter } from "./chapters.ts";
import { scoreHuman } from "./human-score.ts";
import { traceHuman } from "./human.ts";
import type { Difficulty, Puzzle } from "./types.ts";

export type LadderRow = { id: string; chapter: Chapter; search: number; difficulty: number };

const ORDER: Record<Difficulty, number> = { normal: 0, hard: 1, ultra: 2 };

/**
 * Lays every puzzle out as one ladder, cut into chapters by the technique a puzzle is built
 * around. Inside a chapter, puzzles go by the simulated search time, averaged over the board's turns (search-time.ts: how long a
 * person scanning the board takes to find each move, so a bigger board counts by itself), and a
 * chapter starts with quick finds and builds up.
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
      search: scores.search,
      difficulty: scores.difficulty,
      origin: ORDER[puzzle.difficulty] * 1000 + puzzle.level,
    };
  });
  // The introduction keeps its hand-made order (6×6 singles, then locks); its search times are close.
  const within = (row: (typeof rows)[number]) => (row.chapter === "intro" ? row.origin : row.search);
  rows.sort((a, b) => CHAPTERS.indexOf(a.chapter) - CHAPTERS.indexOf(b.chapter) || within(a) - within(b) || a.search - b.search || a.difficulty - b.difficulty || a.origin - b.origin);
  return rows.map(({ id, chapter, search, difficulty }) => ({ id, chapter, search, difficulty }));
}
