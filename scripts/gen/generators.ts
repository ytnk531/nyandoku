import { attemptPuzzle, generateRepaired, type GenerateSpec } from "../../src/game/generate.ts";
import { mulberry32 } from "../../src/game/rng.ts";
import { firstForcedCat, isThoughtful, logicCap, measureLight, measurePuzzle, regionShape } from "../../src/game/opening.ts";
import { ratePuzzle } from "../../src/game/rate.ts";
import type { Puzzle } from "../../src/game/types.ts";
import { flipBorder, restoreShape, widenForced } from "./shape-move.ts";
import type { Generator, GenRequest } from "./types.ts";

function specOf(request: GenRequest, style: GenerateSpec["style"]): GenerateSpec {
  return {
    difficulty: request.difficulty,
    size: request.size,
    givens: request.givens,
    style,
    minRegion: request.minRegion,
    maxRegion: request.size * request.size,
  };
}

function once(request: GenRequest, style: GenerateSpec["style"]): Puzzle | null {
  return attemptPuzzle(specOf(request, style), request.seed, 1).puzzle;
}

function repaired(request: GenRequest, style: GenerateSpec["style"]): Puzzle | null {
  return generateRepaired(specOf(request, style), request.seed, 8);
}

/** Pull extra cells into a region that simple rules already solved. */
function quiet(puzzle: Puzzle, minRegion: number, rounds: number): Puzzle {
  let current = puzzle;
  for (let round = 0; round < rounds; round += 1) {
    const open = measureLight(current);
    if (open.instantCats === 0 && open.logicCats <= logicCap(current.difficulty, current.size)) return current;
    const forced = firstForcedCat(current);
    if (forced === null) return current;
    const next = widenForced(current, forced, minRegion);
    if (!next) return current;
    current = next;
  }
  return current;
}

function widenRegion(puzzle: Puzzle, home: number, minRegion: number): Puzzle | null {
  for (let index = 0; index < puzzle.regions.length; index += 1) {
    if (puzzle.regions[index] !== home) continue;
    const next = widenForced(puzzle, index, minRegion);
    if (next) return next;
  }
  return null;
}

function climb(puzzle: Puzzle, seed: number, steps: number, minRegion: number): Puzzle {
  const rng = mulberry32(seed);
  let current = puzzle;
  let score = quietScore(current, minRegion);
  for (let step = 0; step < steps; step += 1) {
    const index = rng.int(current.regions.length);
    const next = flipBorder(current, index, minRegion);
    if (!next) continue;
    const value = quietScore(next, minRegion);
    if (value >= score) {
      current = next;
      score = value;
    }
  }
  return current;
}

function quietScore(puzzle: Puzzle, minRegion: number): number {
  const open = measureLight(puzzle);
  const shape = regionShape(puzzle.size, puzzle.regions);
  const cap = logicCap(puzzle.difficulty, puzzle.size);
  return (
    (open.stepsToFirstCat ?? 12) -
    open.instantCats * 40 -
    Math.max(0, open.logicCats - cap) * 6 -
    shape.tiny * 30 -
    shape.shortStraight * 8 -
    Math.max(0, minRegion - shape.min) * 20
  );
}

export const GENERATORS: Generator[] = [
  {
    id: "grow",
    idea: "現行。ねこを先に置き、領域をランダムに伸ばして、答えが一つの盤面だけ残す。",
    generate: (request) => once(request, "skew"),
  },
  {
    id: "blob",
    idea: "領域をかたまりに伸ばす。細い直線より、まとまった色を優先する。",
    generate: (request) => once(request, "blob"),
  },
  {
    id: "stall",
    idea: "別解を壊したあと、単純規則で最初に決まる色へマスを足し、そこで手が止まるようにする。",
    generate: (request) => {
      const puzzle = repaired(request, "skew");
      return puzzle ? quiet(puzzle, request.minRegion, 8) : null;
    },
  },
  {
    id: "anneal",
    idea: "別解を壊した盤面の境界を動かし、即決が減る方向だけ残す山登り。",
    generate: (request) => {
      const puzzle = repaired(request, "skew");
      return puzzle ? climb(puzzle, request.seed ^ 0x9e3779b9, 8, request.minRegion) : null;
    },
  },
];

export const BLEND: Generator = {
  id: "blend",
  idea: "かたまりに伸ばし、即決した色へマスを足し、そのあと境界を少し登る。",
  generate: (request) => {
    const puzzle = repaired(request, "blob");
    if (!puzzle) return null;
    return climb(quiet(puzzle, request.minRegion, 8), request.seed ^ 0x85ebca6b, 6, request.minRegion);
  },
};

/**
 * Grow a blob, force the regions back to the size floor, then walk the
 * border until simple rules stop placing cats. Returns null when the
 * board is still a glance.
 */
export const CRAFT: Generator = {
  id: "craft",
  idea: "領域を最小サイズまで戻してから、単純規則で止まる境界だけを残す。",
  generate: (request) => craftPuzzle(request),
};

function strictQuiet(puzzle: Puzzle, minRegion: number, rounds: number): Puzzle {
  let current = puzzle;
  for (let round = 0; round < rounds; round += 1) {
    const shape = regionShape(current.size, current.regions);
    if (shape.min < minRegion || shape.tiny > 0 || shape.shortStraight > 0) return current;
    const open = measureLight(current);
    if (open.instantCats === 0 && open.logicCats <= logicCap(current.difficulty, current.size)) return current;
    const forced = firstForcedCat(current);
    if (forced === null) return current;
    const next = widenRegion(current, current.regions[forced]!, minRegion);
    if (!next) return current;
    current = next;
  }
  return current;
}

/** Apply the craft shape rules to a board that already has one answer. */
export function polishBoard(puzzle: Puzzle, minRegion: number): Puzzle | null {
  const shaped = restoreShape(puzzle, minRegion);
  if (!shaped) return null;
  const current = strictQuiet(shaped, minRegion, 16);
  const shape = regionShape(current.size, current.regions);
  if (shape.min < minRegion || shape.tiny > 0 || shape.shortStraight > 0) return null;
  const opening = measurePuzzle(current);
  return isThoughtful(current, opening, shape, minRegion) ? current : null;
}

function legalShape(puzzle: Puzzle, minRegion: number): boolean {
  const shape = regionShape(puzzle.size, puzzle.regions);
  return shape.min >= minRegion && shape.tiny === 0 && shape.shortStraight === 0;
}

/** Nudge a quiet board until a second guess is required. */
function deepen(puzzle: Puzzle, minRegion: number, seed: number): Puzzle | null {
  const rng = mulberry32(seed);
  let current = puzzle;
  for (let step = 0; step < 12; step += 1) {
    if (legalShape(current, minRegion) && ratePuzzle(current).tier === "nested") {
      const shape = regionShape(current.size, current.regions);
      const opening = measurePuzzle(current);
      if (isThoughtful(current, opening, shape, minRegion)) return current;
    }
    const next = flipBorder(current, rng.int(current.regions.length), minRegion);
    if (!next || !legalShape(next, minRegion)) continue;
    const open = measureLight(next);
    if (open.instantCats > 0 || open.logicCats > logicCap(next.difficulty, next.size)) continue;
    current = next;
  }
  return null;
}

/**
 * `quietOnly`: keep any board with a legal shape whose opening is quiet (no cat at a glance, few
 * cats from simple rules), without asking the old solver (deduce.ts) for a contra/nested tier.
 * The human-score climb that follows decides the technique; see build-loops.ts.
 */
export function craftPuzzle(request: GenRequest, options: { quietOnly?: boolean } = {}): Puzzle | null {
  const puzzle = repaired(request, "blob");
  if (!puzzle) return null;
  const shaped = restoreShape(puzzle, request.minRegion);
  if (!shaped) return null;
  const current = strictQuiet(shaped, request.minRegion, 16);
  if (!legalShape(current, request.minRegion)) return null;
  if (options.quietOnly) {
    const open = measureLight(current);
    return open.instantCats === 0 && open.logicCats <= logicCap(current.difficulty, current.size) ? current : null;
  }
  const shape = regionShape(current.size, current.regions);
  const opening = measurePuzzle(current);
  if (isThoughtful(current, opening, shape, request.minRegion)) return current;
  if (request.difficulty !== "ultra") return null;
  return deepen(current, request.minRegion, request.seed ^ 0x51edee);
}
