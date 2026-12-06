import { shapeScore } from "./evaluate.ts";
import { HUMAN_TIER, traceHuman, type HumanTechnique, type HumanTrace } from "./human.ts";
import type { Difficulty, Puzzle } from "./types.ts";

/**
 * Scores from the human-order solver (`human.ts`). The key technique is the
 * hardest one a person needs. Difficulty starts from its floor; fun rewards
 * moments where the key technique unlocks a run of cats, and penalises long
 * stretches of plain marking and any trial placement.
 * See docs/evaluation.md, "人の手筋での採点".
 */

export type KeyTechnique = Exclude<HumanTechnique, "memo">;

export type HumanScores = {
  solved: boolean;
  key: KeyTechnique | null;
  difficulty: number;
  fun: number;
  /** Moves that use the key technique. */
  keyMoves: number;
  /** Key moves followed by at least two cats before the next key move. */
  climaxes: number;
  /** Key moves that were the only move of their kind at that moment. */
  bottlenecks: number;
  /** Longest run of single/lock moves between harder moves, in moves. */
  longestEasyRun: number;
  /** Largest number of colors or lines counted together. */
  widestCount: number;
  trials: number;
  /** Where the last key move sits, 0 = first move, 1 = last. */
  lastKeyAt: number;
};

const FLOOR: Record<KeyTechnique, number> = {
  single: 20,
  lock: 28,
  attack: 36,
  "count-2": 48,
  "count-n": 60,
  "short-trial": 70,
  "long-trial": 80,
  "nested-trial": 88,
};

export function scoreHuman(puzzle: Puzzle, trace: HumanTrace = traceHuman(puzzle)): HumanScores {
  const moves = trace.moves.filter((move) => move.technique !== "memo");
  let key: KeyTechnique | null = null;
  for (const move of moves) {
    const technique = move.technique as KeyTechnique;
    if (key === null || HUMAN_TIER[technique] > HUMAN_TIER[key]) key = technique;
  }
  const keyTier = key === null ? 0 : HUMAN_TIER[key];
  // Counting of either width is one family for climaxes.
  const isKey = (technique: HumanTechnique) => {
    const tier = HUMAN_TIER[technique];
    if (keyTier >= 5 && keyTier <= 6) return tier >= 5;
    return tier >= keyTier;
  };
  let keyMoves = 0;
  let climaxes = 0;
  let bottlenecks = 0;
  let longestEasyRun = 0;
  let easyRun = 0;
  let widestCount = 0;
  let trials = 0;
  let catsSinceKey = -1;
  let lastKeyIndex = 0;
  moves.forEach((move, index) => {
    const tier = HUMAN_TIER[move.technique];
    if (move.span) widestCount = Math.max(widestCount, move.span);
    if (tier >= 7) trials += 1;
    if (tier <= 2) {
      easyRun += 1;
      longestEasyRun = Math.max(longestEasyRun, easyRun);
    } else {
      easyRun = 0;
    }
    if (key !== null && keyTier >= 3 && isKey(move.technique)) {
      keyMoves += 1;
      lastKeyIndex = index;
      if (catsSinceKey >= 2) climaxes += 1;
      catsSinceKey = 0;
      if (move.options === 1) bottlenecks += 1;
    } else if (catsSinceKey >= 0) {
      catsSinceKey += move.cats.length;
    }
  });
  if (catsSinceKey >= 2) climaxes += 1;
  const lastKeyAt = moves.length <= 1 ? 0 : lastKeyIndex / (moves.length - 1);
  const size = puzzle.size;

  const hardMoves = moves.filter((move) => HUMAN_TIER[move.technique] >= 5).length;
  const difficulty =
    key === null
      ? 0
      : Math.round(
          FLOOR[key] +
            10 *
              (0.4 * clamp((size - 6) / 5) +
                0.25 * clamp(hardMoves / 4) +
                0.15 * clamp(bottlenecks / 3) +
                0.1 * clamp((widestCount - 2) / 3) +
                0.1 * clamp(moves.length / (size * size * 0.6))),
        );

  const variety = new Set(moves.map((move) => (move.technique === "count-n" ? "count-2" : move.technique))).size;
  const fun = Math.round(
    100 *
      clamp(
        0.32 * clamp(climaxes / 3) +
          0.14 * clamp(bottlenecks / 2) +
          0.14 * clamp((variety - 1) / 4) +
          0.16 * (1 - clamp((longestEasyRun - size * 0.6) / (size * 1.2))) +
          0.1 * (lastKeyAt >= 0.5 ? 1 : lastKeyAt * 2) +
          0.14 * shapeScore(puzzle) -
          0.25 * trials,
      ),
  );

  return { solved: trace.solved, key, difficulty, fun, keyMoves, climaxes, bottlenecks, longestEasyRun, widestCount, trials, lastKeyAt };
}

/**
 * How much searching a person does: every move harder than a single costs its tier above a
 * single, divided by how many such moves were on the board at once (one hidden move is the
 * hardest to find). Old normal 6–10 felt hard in play: 12–16 attack and lock moves, often the
 * only one available, many before the first cat, right after five 6×6 boards solved by singles
 * alone. Their difficulty score (38–39) barely moved; this load (8–14 against 0–2) does.
 */
export function humanLoad(trace: HumanTrace): number {
  let load = 0;
  for (const move of trace.moves) {
    if (move.technique === "memo" || move.technique === "single") continue;
    load += (HUMAN_TIER[move.technique] - HUMAN_TIER.single) / Math.max(1, move.options);
  }
  return load;
}

/** What a level is built to need. Levels 1–5 are the easy introduction. */
export type HumanSpec = {
  key: KeyTechnique;
  /** Moves of the key family (counting of any width counts for counting keys). */
  minKeyMoves: number;
  minClimaxes: number;
  minWidest?: number;
};

export function specFor(difficulty: Difficulty, level: number): HumanSpec | null {
  if (level <= 5) return null;
  if (difficulty === "normal") {
    if (level <= 15) return { key: "attack", minKeyMoves: 2, minClimaxes: 1 };
    return { key: "count-2", minKeyMoves: 1, minClimaxes: 1 };
  }
  if (difficulty === "hard") {
    if (level <= 30) return { key: "count-2", minKeyMoves: 2, minClimaxes: 2 };
    return { key: "count-n", minKeyMoves: 2, minClimaxes: 2 };
  }
  if (level <= 25) return { key: "count-n", minKeyMoves: 3, minClimaxes: 2 };
  return { key: "count-n", minKeyMoves: 4, minClimaxes: 2, minWidest: 4 };
}

/** 0 when the puzzle meets its spec, otherwise how far it is (lower is worse). */
export function specGap(scores: HumanScores, spec: HumanSpec): number {
  if (!scores.solved || scores.key === null) return -100;
  let gap = 0;
  const tierGap = HUMAN_TIER[scores.key] - HUMAN_TIER[spec.key];
  if (tierGap !== 0) gap -= 10 * Math.abs(tierGap);
  gap -= 2 * Math.max(0, spec.minKeyMoves - scores.keyMoves);
  gap -= 2 * Math.max(0, spec.minClimaxes - scores.climaxes);
  if (spec.minWidest) gap -= Math.max(0, spec.minWidest - scores.widestCount);
  return gap;
}

/** Fun a later level must reach. */
export const HUMAN_FUN_MIN = 45;

function clamp(value: number): number {
  return Math.max(0, Math.min(1, value));
}
