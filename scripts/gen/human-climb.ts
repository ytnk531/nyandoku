import { mulberry32 } from "../../src/game/rng.ts";
import { measureLight, regionShape } from "../../src/game/opening.ts";
import { scoreHuman, specGap, type HumanScores, type HumanSpec } from "../../src/game/human-score.ts";
import type { Puzzle } from "../../src/game/types.ts";
import { flipBorder } from "./shape-move.ts";

export type Climbed = { puzzle: Puzzle; scores: HumanScores; value: number; meets: boolean };

/** Shape rules every later level keeps: no 1–2 cell regions, no short straight regions, a size floor, no cat at a glance. */
export function legalLater(puzzle: Puzzle, minRegion: number): boolean {
  const shape = regionShape(puzzle.size, puzzle.regions);
  if (shape.min < minRegion || shape.tiny > 0 || shape.shortStraight > 0) return false;
  return measureLight(puzzle).instantCats === 0;
}

export function valueOf(scores: HumanScores, spec: HumanSpec): number {
  return specGap(scores, spec) * 100 + scores.fun;
}

/**
 * Hill-climb region borders toward the spec, then toward fun. Each step moves
 * one border cell to a neighbor region while the answer stays unique.
 */
export type ClimbScorer = (puzzle: Puzzle) => HumanScores;

export function climbHuman(start: Puzzle, spec: HumanSpec, minRegion: number, seed: number, steps: number, score: ClimbScorer = (puzzle) => scoreHuman(puzzle)): Climbed {
  const rng = mulberry32(seed);
  let current = start;
  let scores = score(current);
  let value = valueOf(scores, spec);
  let best: Climbed = { puzzle: current, scores, value, meets: specGap(scores, spec) === 0 };
  let stale = 0;
  for (let step = 0; step < steps && stale < steps / 2; step += 1) {
    const next = flipBorder(current, rng.int(current.regions.length), minRegion);
    if (!next || !legalLater(next, minRegion)) {
      stale += 1;
      continue;
    }
    const nextScores = score(next);
    const nextValue = valueOf(nextScores, spec);
    // Mostly uphill, with a small chance to cross a shallow dip.
    if (nextValue >= value || (nextValue > value - 8 && rng.next() < 0.08)) {
      stale = nextValue > value ? 0 : stale + 1;
      current = next;
      scores = nextScores;
      value = nextValue;
      if (value > best.value) best = { puzzle: current, scores, value, meets: specGap(scores, spec) === 0 };
    } else {
      stale += 1;
    }
  }
  return best;
}
