/** What each new board kind of the 巡 rounds (src/game/loops.ts) must be; build-loops.ts makes them, check-evaluation.ts checks them. */
import { scoreHuman, type HumanSpec } from "../../src/game/human-score.ts";
import type { LoopKind } from "../../src/game/loops.ts";
import type { Difficulty, Puzzle } from "../../src/game/types.ts";

export type KindSpec = {
  spec: HumanSpec;
  size: number;
  /** Pack-style difficulty passed to the crafter: "ultra" lets it deepen boards toward count-n. */
  craft: Difficulty;
  givens: () => number;
  minRegion: number;
  search: [number, number];
  funMin: number;
};

/**
 * Bands come from the chapters players already know (search/fun of the ladder boards, 2026-12-19):
 * 初級 8×8 search 24–63, 中級 11×11 87–152, 上級 10×10 74–161, 上級 11×11 98–260 (fun 58–76).
 */
export const KINDS: Record<LoopKind, KindSpec> = {
  warmup: { spec: { key: "attack", minKeyMoves: 2, minClimaxes: 1 }, size: 8, craft: "normal", givens: () => 1, minRegion: 3, search: [22, 58], funMin: 64 },
  pair11: { spec: { key: "count-2", minKeyMoves: 3, minClimaxes: 2 }, size: 11, craft: "hard", givens: () => 0, minRegion: 4, search: [85, 160], funMin: 64 },
  group10: { spec: { key: "count-n", minKeyMoves: 3, minClimaxes: 2 }, size: 10, craft: "ultra", givens: () => 0, minRegion: 4, search: [74, 170], funMin: 60 },
  group11: { spec: { key: "count-n", minKeyMoves: 3, minClimaxes: 2 }, size: 11, craft: "ultra", givens: () => 0, minRegion: 4, search: [98, 400], funMin: 60 },
  boss: { spec: { key: "count-n", minKeyMoves: 4, minClimaxes: 2 }, size: 11, craft: "ultra", givens: () => 0, minRegion: 4, search: [120, 400], funMin: 60 },
};

export type Candidate = { puzzle: Puzzle; fun: number; search: number; difficulty: number };

export function judge(kind: LoopKind, puzzle: Puzzle): Candidate | null {
  const want = KINDS[kind];
  if (puzzle.size !== want.size) return null;
  const scores = scoreHuman(puzzle);
  if (!scores.solved || scores.trials > 0 || scores.key !== want.spec.key) return null;
  if (scores.keyMoves < want.spec.minKeyMoves || scores.climaxes < want.spec.minClimaxes) return null;
  if (scores.fun < want.funMin || scores.search < want.search[0] || scores.search > want.search[1]) return null;
  return { puzzle, fun: scores.fun, search: scores.search, difficulty: scores.difficulty };
}

