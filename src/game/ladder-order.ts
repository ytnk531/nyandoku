import { chapterForKey, CHAPTERS, EXTRA_FROM, type Chapter } from "./chapters.ts";
import { scoreHuman } from "./human-score.ts";
import { traceHuman } from "./human.ts";
import type { Difficulty, Puzzle } from "./types.ts";

export type LadderRow = { id: string; chapter: Chapter; search: number; difficulty: number };

const ORDER: Record<Difficulty, number> = { normal: 0, hard: 1, ultra: 2 };

/**
 * Puzzles kept in the packs (old clears and saves still find them) but not on the ladder.
 * normal-2…5 were more 6×6 boards of lone open cells after normal-1, and hard-2 an 8×8 board with
 * one 1列そろい: solved at a glance, and the player said that many of them in a row made them want
 * to quit (2026-12-07). normal-1 still teaches the rules; the 8×8 boards with several 1列そろい follow.
 */
export { EXTRA_FROM };

export function isExtra(puzzle: Pick<Puzzle, "difficulty" | "level">): boolean {
  return puzzle.difficulty === "normal" && puzzle.level >= EXTRA_FROM;
}

export const OFF_LADDER: ReadonlySet<string> = new Set(["normal-2", "normal-3", "normal-4", "normal-5", "hard-2"]);

/**
 * Lays every puzzle out as one ladder, cut into chapters by the technique a puzzle is built
 * around. Inside a chapter, puzzles go by the simulated search time, averaged over the board's turns (search-time.ts: how long a
 * person scanning the board takes to find each move, so a bigger board counts by itself), and a
 * chapter starts with quick finds and builds up.
 * scripts/build-ladder.ts writes the result to src/data/ladder.json.
 */
export function orderLadder(puzzles: readonly Puzzle[]): LadderRow[] {
  const rows = puzzles.filter((puzzle) => !OFF_LADDER.has(puzzle.id)).map((puzzle) => {
    const trace = traceHuman(puzzle);
    const scores = scoreHuman(puzzle, trace);
    if (!scores.solved || scores.key === null) throw new Error(`${puzzle.id} does not solve with human techniques`);
    return {
      id: puzzle.id,
      chapter: isExtra(puzzle) ? ("extra" as const) : chapterForKey(scores.key),
      search: scores.search,
      difficulty: scores.difficulty,
      origin: ORDER[puzzle.difficulty] * 100_000 + puzzle.level,
    };
  });
  // 番外 keeps pack order: each batch of build-extra.ts climbs by search, and a later batch goes
  // after the earlier ones so no board a player has open moves.
  const within = (row: (typeof rows)[number]) => (row.chapter === "extra" ? row.origin : row.search);
  rows.sort((a, b) => CHAPTERS.indexOf(a.chapter) - CHAPTERS.indexOf(b.chapter) || within(a) - within(b) || a.search - b.search || a.difficulty - b.difficulty || a.origin - b.origin);
  return rows.map(({ id, chapter, search, difficulty }) => ({ id, chapter, search, difficulty }));
}
