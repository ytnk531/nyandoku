import { tracePuzzle } from "./deduce.ts";
import type { Puzzle, Step, Technique } from "./types.ts";
import type { Tier } from "./rate.ts";

/**
 * Weights are fixed, not fitted to one catalog.
 * Difficulty is mostly the deepest technique, because that is what a player
 * has to know. Fun rewards a burst after a hard step, a mix of techniques,
 * and a shape that is readable. Substance rewards how much solving there is.
 */
export const SCORE_WEIGHTS = {
  difficulty: { size: 0.5, intensity: 0.22, branching: 0.12, length: 0.1, late: 0.06 },
  fun: { insight: 0.3, variety: 0.16, rhythm: 0.16, balance: 0.14, finish: 0.1, shape: 0.14 },
  substance: { steps: 0.34, volume: 0.24, climaxes: 0.2, size: 0.1, depth: 0.12 },
} as const;

/**
 * Minimum fun, by the deepest technique the puzzle actually uses.
 * These sit next to the original catalog's median for that same stage.
 * One global cut at the overall median (77) would reject every singles
 * puzzle and almost every lock, including the original's own.
 */
export const FUN_MIN: Record<Exclude<Tier, "unsolved">, number> = {
  singles: 36,
  lock: 58,
  contra: 76,
  nested: 87,
};

/**
 * Floors sit close enough that a large board of an easier stage can outrank
 * a small board of the next stage. A pure stage gap would place every 11×11
 * lock after every 8×8 contradiction, and the longer puzzle would then be
 * the easier level. The gap is still wide enough that a stage change is the
 * biggest single jump in the score.
 */
const TIER_FLOOR: Record<Exclude<Tier, "unsolved">, number> = {
  singles: 22,
  lock: 30,
  contra: 36,
  nested: 56,
};

const TECHNIQUE_COST: Record<Technique, number> = {
  given: 0,
  "row-taken": 1,
  "col-taken": 1,
  "region-taken": 1,
  neighbor: 1,
  "row-single": 2,
  "col-single": 2,
  "region-single": 2,
  "region-lock-row": 5,
  "region-lock-col": 5,
  "row-lock-region": 5,
  "col-lock-region": 5,
  contradiction: 9,
};

export type Scores = {
  difficulty: number;
  fun: number;
  substance: number;
  tier: Exclude<Tier, "unsolved"> | "unsolved";
};

export function scorePuzzle(puzzle: Puzzle): Scores {
  const trace = tracePuzzle(puzzle, { locks: true, contradiction: true, depth: 2 });
  if (!trace.solved) return { difficulty: 0, fun: 0, substance: 0, tier: "unsolved" };
  return scoreSteps(puzzle, trace.steps);
}

export function scoreSteps(puzzle: Puzzle, steps: readonly Step[]): Scores {
  const tier = tierOf(steps);
  return {
    difficulty: difficultyScore(puzzle, steps, tier),
    fun: funScore(puzzle, steps),
    substance: substanceScore(puzzle, steps),
    tier,
  };
}

export function funParts(puzzle: Puzzle, steps: readonly Step[]) {
  const bursts = insightBursts(steps);
  const waves = singleWaves(steps);
  return {
    bursts,
    waves,
    insight: clamp(bursts / 3, 0, 1),
    variety: varietyOf(steps),
    rhythm: clamp((bursts + waves * 0.45) / Math.max(4, puzzle.size * 0.7), 0, 1),
    balance: balanceOf(steps),
    finish: finishOf(steps),
    shape: shapeScore(puzzle),
    steps: steps.length,
  };
}

export function tierOf(steps: readonly Step[]): Exclude<Tier, "unsolved"> {
  if (steps.some((step) => step.depth === 3)) return "nested";
  if (steps.some((step) => step.technique === "contradiction")) return "contra";
  if (steps.some((step) => step.technique.includes("lock"))) return "lock";
  return "singles";
}

function difficultyScore(puzzle: Puzzle, steps: readonly Step[], tier: Exclude<Tier, "unsolved">): number {
  const floor = TIER_FLOOR[tier];
  const room = 30;
  const sizePart = clamp((puzzle.size - 6) / 5, 0, 1);
  const intensity = intensityOf(steps, tier);
  const branching = branchingOf(steps);
  const late = lateness(steps, tier);
  const length = clamp(steps.length / (puzzle.size * puzzle.size * 1.15), 0, 1);
  const mix = SCORE_WEIGHTS.difficulty;
  const inside =
    (mix.size * sizePart + mix.intensity * intensity + mix.branching * branching + mix.late * late + mix.length * length) /
    (mix.size + mix.intensity + mix.branching + mix.late + mix.length);
  return Math.round(clamp(floor + room * inside, 0, 100));
}

function intensityOf(steps: readonly Step[], tier: Exclude<Tier, "unsolved">): number {
  const scale = Math.max(6, steps.length * 0.18);
  if (tier === "singles") {
    const singles = steps.filter((step) => step.technique.endsWith("single")).length;
    return clamp(singles / scale, 0, 1);
  }
  if (tier === "lock") {
    const locks = steps.filter((step) => step.technique.includes("lock")).length;
    return clamp(locks / scale, 0, 1);
  }
  if (tier === "contra") {
    const hits = steps.filter((step) => step.depth === 2 || (step.technique === "contradiction" && step.depth !== 3)).length;
    return clamp(hits / (scale * 0.55), 0, 1);
  }
  const hits = steps.filter((step) => step.depth === 3).length;
  return clamp(hits / (scale * 0.4), 0, 1);
}

function branchingOf(steps: readonly Step[]): number {
  const searches = steps.filter((step) => step.candidates !== undefined);
  if (searches.length === 0) return 0;
  const average = searches.reduce((sum, step) => sum + (step.candidates ?? 0), 0) / searches.length;
  return clamp(average / 36, 0, 1);
}

function lateness(steps: readonly Step[], tier: Exclude<Tier, "unsolved">): number {
  if (steps.length === 0) return 0;
  const index = steps.findIndex((step) => stepDepth(step) === maxDepth(tier));
  if (index < 0) return 0;
  return index / steps.length;
}

function maxDepth(tier: Exclude<Tier, "unsolved">): number {
  if (tier === "nested") return 3;
  if (tier === "contra") return 2;
  if (tier === "lock") return 1;
  return 0;
}

export function stepDepth(step: Step): number {
  if (step.depth === 3) return 3;
  if (step.technique === "contradiction" || step.depth === 2) return 2;
  if (step.technique.includes("lock")) return 1;
  return 0;
}

function funScore(puzzle: Puzzle, steps: readonly Step[]): number {
  const bursts = insightBursts(steps);
  const waves = singleWaves(steps);
  const insight = clamp(bursts / 3, 0, 1);
  const variety = varietyOf(steps);
  const rhythm = clamp((bursts + waves * 0.45) / Math.max(4, puzzle.size * 0.7), 0, 1);
  const balance = balanceOf(steps);
  const finish = finishOf(steps);
  const shape = shapeScore(puzzle);
  const weights = SCORE_WEIGHTS.fun;
  const raw =
    weights.insight * insight +
    weights.variety * variety +
    weights.rhythm * rhythm +
    weights.balance * balance +
    weights.finish * finish +
    weights.shape * shape;
  return Math.round(clamp(raw * 100, 0, 100));
}

function insightBursts(steps: readonly Step[]): number {
  let bursts = 0;
  for (let index = 0; index < steps.length; index += 1) {
    if (stepDepth(steps[index]!) < 1) continue;
    let follow = 0;
    let cats = 0;
    for (let cursor = index + 1; cursor < steps.length; cursor += 1) {
      if (stepDepth(steps[cursor]!) >= 1) break;
      follow += 1;
      if (steps[cursor]!.kind === "cat") cats += 1;
    }
    if (cats >= 1 || follow >= 4) bursts += 1;
  }
  return bursts;
}

function singleWaves(steps: readonly Step[]): number {
  let waves = 0;
  let seenSingle = false;
  let marks = 0;
  for (const step of steps) {
    if (step.technique.endsWith("single")) {
      if (seenSingle && marks >= 2) waves += 1;
      seenSingle = true;
      marks = 0;
      continue;
    }
    if (seenSingle && stepDepth(step) === 0) marks += 1;
  }
  if (seenSingle && marks >= 2) waves += 1;
  return waves;
}

function varietyOf(steps: readonly Step[]): number {
  const families = new Set<string>();
  for (const step of steps) {
    const depth = stepDepth(step);
    if (depth >= 1) families.add(depth === 1 ? "lock" : depth === 2 ? "contra" : "nested");
    else if (step.technique.endsWith("single")) families.add("single");
    else families.add("bookkeeping");
  }
  return clamp(families.size / 4, 0, 1);
}

function balanceOf(steps: readonly Step[]): number {
  if (steps.length < 6) return 0.4;
  const thirds = [0, 0, 0];
  steps.forEach((step, index) => {
    const bucket = Math.min(2, Math.floor((index / steps.length) * 3));
    thirds[bucket] = Math.max(thirds[bucket]!, stepDepth(step));
  });
  const cats = [0, 0, 0];
  const catSteps = steps.filter((step) => step.kind === "cat");
  for (let index = 0; index < catSteps.length; index += 1) {
    const bucket = Math.min(2, Math.floor((index / Math.max(1, catSteps.length)) * 3));
    cats[bucket]! += 1;
  }
  const depthSpread = new Set(thirds).size / 3;
  const mean = catSteps.length / 3;
  const deviation = Math.sqrt(cats.reduce((sum, count) => sum + (count - mean) ** 2, 0) / 3);
  const evenCats = mean === 0 ? 0 : clamp(1 - deviation / (mean + 1), 0, 1);
  return clamp(0.45 * depthSpread + 0.55 * evenCats, 0, 1);
}

function finishOf(steps: readonly Step[]): number {
  if (steps.length === 0) return 0;
  const tail = steps.slice(Math.floor(steps.length * 0.6));
  const lateInsight = tail.some((step) => stepDepth(step) >= 1);
  const cats = steps.filter((step) => step.kind === "cat");
  const lastCatAt = cats.length === 0 ? 0 : steps.lastIndexOf(cats[cats.length - 1]!) / steps.length;
  return clamp((lateInsight ? 0.65 : 0.2) + (lastCatAt > 0.72 ? 0.35 : lastCatAt * 0.25), 0, 1);
}

export function shapeScore(puzzle: Puzzle): number {
  const size = puzzle.size;
  const groups = new Map<number, number[]>();
  puzzle.regions.forEach((id, index) => {
    const list = groups.get(id) ?? [];
    list.push(index);
    groups.set(id, list);
  });
  let waste = 0;
  let peri = 0;
  const sizes: number[] = [];
  for (const cells of groups.values()) {
    sizes.push(cells.length);
    const rows = cells.map((index) => Math.floor(index / size));
    const cols = cells.map((index) => index % size);
    const box = (Math.max(...rows) - Math.min(...rows) + 1) * (Math.max(...cols) - Math.min(...cols) + 1);
    waste += box / cells.length;
    const owned = new Set(cells);
    let edges = 0;
    for (const index of cells) {
      const row = Math.floor(index / size);
      const col = index % size;
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const rr = row + dr;
        const cc = col + dc;
        if (rr < 0 || cc < 0 || rr >= size || cc >= size || !owned.has(rr * size + cc)) edges += 1;
      }
    }
    peri += edges / cells.length;
  }
  const count = Math.max(1, groups.size);
  waste /= count;
  peri /= count;
  const mean = sizes.reduce((sum, value) => sum + value, 0) / count;
  const deviation = Math.sqrt(sizes.reduce((sum, value) => sum + (value - mean) ** 2, 0) / count);
  const variety = mean === 0 ? 0 : deviation / mean;
  const smooth = 1 - clamp((peri - 1.2) / 1.5, 0, 1);
  const blob = 1 - clamp(Math.abs(waste - 1.65) / 1.4, 0, 1);
  const spread = variety < 0.35 ? variety / 0.35 : variety > 1.35 ? Math.max(0, 1 - (variety - 1.35) / 1.1) : 1;
  const singles = sizes.filter((value) => value === 1).length;
  const lone = Math.max(0.45, 1 - 0.18 * singles);
  return clamp((0.4 * smooth + 0.3 * blob + 0.3 * spread) * lone, 0, 1);
}

function substanceScore(puzzle: Puzzle, steps: readonly Step[]): number {
  const weights = SCORE_WEIGHTS.substance;
  const stepScore = clamp(steps.length / (puzzle.size * 14), 0, 1);
  const volume = steps.reduce((sum, step) => sum + (step.depth === 3 ? 14 : TECHNIQUE_COST[step.technique]), 0);
  const volumeScore = clamp(volume / (puzzle.size * 28), 0, 1);
  const climaxes = insightBursts(steps);
  const climaxScore = clamp((climaxes * (1 + maxDepth(tierOf(steps)))) / (puzzle.size * 0.85), 0, 1);
  const sizeScore = clamp((puzzle.size - 5) / 6, 0, 1);
  const depthScore = maxDepth(tierOf(steps)) / 3;
  const raw =
    weights.steps * stepScore +
    weights.volume * volumeScore +
    weights.climaxes * climaxScore +
    weights.size * sizeScore +
    weights.depth * depthScore;
  return Math.round(clamp(raw * 100, 0, 100));
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
