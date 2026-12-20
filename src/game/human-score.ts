import { humanEffort } from "./effort.ts";
import { orientedViews, searchTime, stableSearchTime } from "./search-time.ts";
import { experienceOf } from "./experience.ts";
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
  /** Simulated search time over the board's turns (stableSearchTime); places the puzzle inside its band. */
  search: number;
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

/** Points above the floor a puzzle can reach, so a band never reaches the next floor. */
const BAND: Record<KeyTechnique, number> = {
  single: 7,
  lock: 7,
  attack: 10,
  "count-2": 10,
  "count-n": 9,
  "short-trial": 9,
  "long-trial": 7,
  "nested-trial": 10,
};

/**
 * Search time (search-time.ts) that fills the band: about the most the current packs need.
 * Search time replaced humanEffort here: its order inside a chapter barely moves when its
 * constants change (docs/evaluation.md, "探索時間").
 */
const SEARCH_CAP: Record<KeyTechnique, number> = {
  single: 8,
  lock: 25,
  attack: 100,
  "count-2": 200,
  "count-n": 300,
  "short-trial": 600,
  "long-trial": 700,
  "nested-trial": 800,
};

export { humanEffort, searchTime, stableSearchTime };

/**
 * `oneView`: score the board as it faces only, skipping the 7 other orientations. Quicker and
 * rougher; generators may climb with it and still judge with the full score.
 */
export function scoreHuman(puzzle: Puzzle, trace: HumanTrace = traceHuman(puzzle), options: { oneView?: boolean } = {}): HumanScores {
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

  // The technique sets the floor; how much searching it takes places the puzzle inside its band.
  // Both are averaged over the board's 8 orientations: the solver's path depends on which way the
  // board faces (it takes the first move it meets), a person's experience does not.
  const views = key === null || options.oneView ? [{ puzzle, trace }] : orientedViews(puzzle, trace);
  const search = key === null ? 0 : stableSearchTime(puzzle, trace, undefined, views);
  const difficulty = key === null ? 0 : Math.round(FLOOR[key] + BAND[key] * clamp(search / SEARCH_CAP[key]));

  // Fun is the simulated player's remembered fun (experience.ts, "ねこ心拍").
  const fun = Math.round(views.reduce((sum, view) => sum + experienceOf(view.puzzle, view.trace).fun, 0) / views.length);

  return { solved: trace.solved, key, difficulty, search, fun, keyMoves, climaxes, bottlenecks, longestEasyRun, widestCount, trials, lastKeyAt };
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

/** The 番外 chapter (normal-201…, scripts/gen/build-extra.ts): the start of 中級, count-2 used twice. */
export const EXTRA_SPEC: HumanSpec = { key: "count-2", minKeyMoves: 2, minClimaxes: 1 };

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
