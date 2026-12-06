import { shapeScore } from "./evaluate.ts";
import { HUMAN_TIER, traceHuman, type HumanMove, type HumanTechnique, type HumanTrace } from "./human.ts";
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

/** Effort (humanEffort) that fills the band: about the most the current packs need. */
const EFFORT_CAP: Record<KeyTechnique, number> = {
  single: 1,
  lock: 2,
  attack: 12,
  "count-2": 30,
  "count-n": 50,
  "short-trial": 60,
  "long-trial": 70,
  "nested-trial": 80,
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

  // The technique sets the floor; how much searching it takes places the puzzle inside its band.
  const difficulty = key === null ? 0 : Math.round(FLOOR[key] + BAND[key] * clamp(humanEffort(puzzle, trace) / EFFORT_CAP[key]));

  const size = puzzle.size;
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
 * How much searching a person does, on one scale for every technique. Each move costs what
 * its technique takes to spot (counting more colors at once costs more), divided by the
 * square root of how many such moves were on the board at once: one hidden move is the
 * hardest to find. A move that carries on the same scan as the one before (the same technique,
 * with one fewer left) costs a quarter, since the player is already looking there. A bigger
 * board takes longer to scan, by (size / 8)^1.5.
 *
 * Old normal 6–10 felt hard in play: 12–16 attack and lock moves, often the only one
 * available, right after five 6×6 boards solved by singles alone. Their effort (4–6) sits far
 * above the introduction (under 1). Counting five colors costs twice counting three, so
 * the count-n puzzles, which the old score put at 67–69 together, now spread out.
 */
export function humanEffort(puzzle: Pick<Puzzle, "size">, trace: HumanTrace): number {
  let effort = 0;
  let prev: HumanMove | null = null;
  for (const move of trace.moves) {
    if (move.technique === "memo") continue;
    let cost = spotCost(move) / Math.sqrt(Math.max(1, move.options));
    if (prev && prev.technique === move.technique && move.options === prev.options - 1) cost *= SAME_SCAN;
    effort += cost;
    prev = move;
  }
  return effort * (puzzle.size / 8) ** 1.5;
}

const SAME_SCAN = 0.25;

/** What one move takes to spot, before dividing by how many were on the board. */
function spotCost(move: HumanMove): number {
  switch (move.technique) {
    case "memo":
    case "single":
      return 0;
    case "lock":
      return 0.4;
    case "attack":
      return 1;
    case "count-2":
      return 3;
    case "count-n":
      return 3 + 2.5 * ((move.span ?? 3) - 2);
    case "short-trial":
      return 12;
    case "long-trial":
    case "nested-trial":
      return 20;
  }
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
