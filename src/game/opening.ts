import { tracePuzzle } from "./deduce.ts";
import { scorePuzzle } from "./evaluate.ts";
import type { Tier } from "./rate.ts";
import type { Difficulty, Puzzle, Step, Technique } from "./types.ts";

const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

/** What a person spends on a step. A guess costs more than a line that is already forced. */
const HUMAN: Record<Technique, number> = {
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

export type RegionShape = {
  min: number;
  tiny: number;
  shortStraight: number;
  sizes: number[];
};

export type Opening = {
  instantCats: number;
  logicCats: number;
  stepsToFirstCat: number | null;
  simpleFraction: number;
  human: number;
  branches: number;
  tier: Tier;
  difficulty: number;
  substance: number;
  fun: number;
};

export function logicCap(difficulty: Difficulty, size: number): number {
  if (difficulty === "ultra") return 3;
  return Math.floor(size / 2);
}

/** Level 1–5 stay easy. Later boards forbid 1- and 2-cell regions. Hard and ultra aim for 4. */
export function minRegionFor(difficulty: Difficulty, level: number): number {
  if (level <= 5) return 1;
  if (difficulty === "normal") return 3;
  return 4;
}

export function regionShape(size: number, regions: readonly number[]): RegionShape {
  const cells = Array.from({ length: size }, () => [] as number[]);
  regions.forEach((id, index) => {
    if (id >= 0 && id < size) cells[id]!.push(index);
  });
  const sizes = cells.map((list) => list.length);
  let tiny = 0;
  let shortStraight = 0;
  for (const list of cells) {
    if (list.length <= 2) tiny += 1;
    if (list.length >= 2 && list.length <= 4 && isStraight(size, list)) shortStraight += 1;
  }
  return { min: sizes.length > 0 ? Math.min(...sizes) : 0, tiny, shortStraight, sizes };
}

export function measurePuzzle(puzzle: Puzzle): Opening {
  const given = new Set(puzzle.givens);
  const singles = tracePuzzle(puzzle, { locks: false, contradiction: false });
  const locks = tracePuzzle(puzzle, { locks: true, contradiction: false });
  const full = tracePuzzle(puzzle, { locks: true, contradiction: true, depth: 2 });
  const scores = scorePuzzle(puzzle);
  const logicCats = catSteps(locks.steps, given);
  return {
    instantCats: catSteps(singles.steps, given),
    logicCats,
    stepsToFirstCat: stepsUntilCat(locks.steps, given),
    simpleFraction: puzzle.size === 0 ? 0 : logicCats / puzzle.size,
    human: humanCost(full.steps),
    branches: full.steps.filter((step) => step.technique === "contradiction").length,
    tier: scores.tier,
    difficulty: scores.difficulty,
    substance: scores.substance,
    fun: scores.fun,
  };
}

/** Singles and line-locks only, for the inner loop of a search. */
export function measureLight(puzzle: Puzzle): { instantCats: number; logicCats: number; stepsToFirstCat: number | null } {
  const given = new Set(puzzle.givens);
  const singles = tracePuzzle(puzzle, { locks: false, contradiction: false });
  const locks = tracePuzzle(puzzle, { locks: true, contradiction: false });
  return {
    instantCats: catSteps(singles.steps, given),
    logicCats: catSteps(locks.steps, given),
    stepsToFirstCat: stepsUntilCat(locks.steps, given),
  };
}

export function firstForcedCat(puzzle: Puzzle): number | null {
  const given = new Set(puzzle.givens);
  const locks = tracePuzzle(puzzle, { locks: true, contradiction: false });
  for (const step of locks.steps) {
    if (step.kind === "cat" && !given.has(step.index)) return step.index;
  }
  return null;
}

/**
 * A thoughtful board: no 1- or 2-cell region, no short straight region,
 * nothing placed by singles at the start, and a guess is required.
 */
export function isThoughtful(puzzle: Puzzle, opening: Opening, shape: RegionShape, minRegion: number): boolean {
  if (shape.tiny > 0 || shape.min < minRegion || shape.shortStraight > 0) return false;
  if (opening.instantCats > 0) return false;
  if (opening.logicCats > logicCap(puzzle.difficulty, puzzle.size)) return false;
  if (puzzle.difficulty === "ultra") return opening.tier === "nested";
  return opening.tier === "contra" || opening.tier === "nested";
}

function catSteps(steps: readonly Step[], given: ReadonlySet<number>): number {
  return steps.filter((step) => step.kind === "cat" && !given.has(step.index)).length;
}

function stepsUntilCat(steps: readonly Step[], given: ReadonlySet<number>): number | null {
  for (let index = 0; index < steps.length; index += 1) {
    const step = steps[index]!;
    if (step.kind === "cat" && !given.has(step.index)) return index;
  }
  return null;
}

function humanCost(steps: readonly Step[]): number {
  let total = 0;
  for (const step of steps) {
    const weight = HUMAN[step.technique] ?? 1;
    total += step.depth === 3 ? weight + 6 : weight;
  }
  return total;
}

function isStraight(size: number, cells: readonly number[]): boolean {
  const rows = new Set<number>();
  const cols = new Set<number>();
  for (const index of cells) {
    rows.add(Math.floor(index / size));
    cols.add(index % size);
  }
  return rows.size === 1 || cols.size === 1;
}

export { DIRS };
