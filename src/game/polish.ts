import { borderNeighbors } from "./generate.ts";
import { FUN_MIN, scorePuzzle, type Scores } from "./evaluate.ts";
import type { Rng } from "./rng.ts";
import type { Tier } from "./rate.ts";
import type { Puzzle } from "./types.ts";

/**
 * From a puzzle that is already the wanted tier, try single border moves
 * and keep the one whose fun score rises. A dull board often has a neighbor
 * with one more insight, so this is cheaper than throwing the board away.
 * A puzzle that already clears the stage bar is returned as it is.
 */
export function polishPuzzle(puzzle: Puzzle, tier: Exclude<Tier, "unsolved">, rng: Rng): Puzzle {
  const bar = FUN_MIN[tier];
  let best = puzzle;
  let bestScores = scorePuzzle(puzzle);
  if (bestScores.tier !== tier || bestScores.fun >= bar) return best;
  const width = tier === "nested" ? 16 : 20;
  for (let round = 0; round < 2 && bestScores.fun < bar; round += 1) {
    const next = bestNeighbor(best, tier, rng, width, bestScores);
    if (!next) break;
    best = next.puzzle;
    bestScores = next.scores;
  }
  return best;
}

function bestNeighbor(
  puzzle: Puzzle,
  tier: Exclude<Tier, "unsolved">,
  rng: Rng,
  width: number,
  current: Scores,
): { puzzle: Puzzle; scores: Scores } | null {
  let best: { puzzle: Puzzle; scores: Scores } | null = null;
  for (const nudged of borderNeighbors(puzzle, rng, width)) {
    const scores = scorePuzzle(nudged);
    if (scores.tier !== tier) continue;
    if (scores.fun < current.fun) continue;
    if (scores.fun === current.fun && scores.substance <= current.substance) continue;
    if (!best || scores.fun > best.scores.fun || (scores.fun === best.scores.fun && scores.substance > best.scores.substance)) {
      best = { puzzle: nudged, scores };
    }
  }
  return best;
}
