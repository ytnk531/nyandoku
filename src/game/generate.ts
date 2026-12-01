import { tracePuzzle } from "./deduce.ts";
import { mulberry32, shuffle, type Rng } from "./rng.ts";
import { countSolutions } from "./solver.ts";
import type { Difficulty, Puzzle } from "./types.ts";

const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

export type GenerateSpec = {
  difficulty: Difficulty;
  size: number;
  givens: number;
  style: "compact" | "wild";
  minRegion: number;
  maxRegion: number;
};

export const SPECS: Record<Difficulty, GenerateSpec> = {
  normal: { difficulty: "normal", size: 5, givens: 1, style: "compact", minRegion: 2, maxRegion: 8 },
  hard: { difficulty: "hard", size: 6, givens: 1, style: "wild", minRegion: 2, maxRegion: 12 },
  ultra: { difficulty: "ultra", size: 7, givens: 0, style: "wild", minRegion: 2, maxRegion: 16 },
};

export type Attempt = {
  puzzle: Puzzle | null;
  reason: string;
};

export function attemptPuzzle(spec: GenerateSpec, seed: number, level = 0): Attempt {
  const rng = mulberry32(seed);
  const cats = randomPlacement(spec.size, rng);
  if (!cats) return { puzzle: null, reason: "placement" };

  const grown = growRegions(spec.size, cats, rng, spec.style);
  if (!grown) return { puzzle: null, reason: "grow" };
  const regions = permuteRegions(spec.size, grown, rng);
  if (!regionsAreConnected(spec.size, regions)) return { puzzle: null, reason: "split" };

  const sizes = Array(spec.size).fill(0);
  for (const id of regions) sizes[id] += 1;
  if (sizes.some((size) => size < spec.minRegion || size > spec.maxRegion)) {
    return { puzzle: null, reason: "size" };
  }

  const catCells = cats.map((col, row) => row * spec.size + col);
  const seenRegions = new Set(catCells.map((index) => regions[index]));
  if (seenRegions.size !== spec.size) return { puzzle: null, reason: "cats" };

  const givens = pickGivens(spec.givens, catCells, rng);
  const counted = countSolutions(spec.size, regions, givens, 2);
  if (counted.count !== 1 || !counted.solution) return { puzzle: null, reason: "multi" };
  for (let row = 0; row < spec.size; row += 1) {
    if (counted.solution[row] !== cats[row]) return { puzzle: null, reason: "mismatch" };
  }

  const puzzle: Puzzle = {
    id: `${spec.difficulty}-${level || seed}`,
    difficulty: spec.difficulty,
    level,
    size: spec.size,
    regions,
    givens,
    solution: counted.solution,
  };
  if (!meetsDifficulty(puzzle)) return { puzzle: null, reason: "logic" };
  return { puzzle, reason: "ok" };
}

export function generateWithBudget(spec: GenerateSpec, budgetMs: number): Puzzle | null {
  const started = Date.now();
  let seed = (Math.floor(Math.random() * 0x7fffffff) ^ Date.now()) >>> 0;
  let fallback: Puzzle | null = null;
  while (Date.now() - started < budgetMs) {
    const strict = attemptPuzzle(spec, seed, 0);
    if (strict.puzzle) {
      return { ...strict.puzzle, id: `random-${spec.difficulty}-${seed}`, level: 0 };
    }
    if (!fallback) {
      const raw = generateUnique(spec, seed);
      if (raw) fallback = { ...raw, id: `random-${spec.difficulty}-${seed}`, level: 0 };
    }
    seed = (seed + 1) >>> 0;
  }
  return fallback;
}

function meetsDifficulty(puzzle: Puzzle): boolean {
  const singles = tracePuzzle(puzzle, { locks: false, contradiction: false });
  const logic = tracePuzzle(puzzle, { locks: true, contradiction: false });
  const deep = tracePuzzle(puzzle, { locks: true, contradiction: true });
  if (!deep.solved || deep.contradicted) return false;
  if (puzzle.difficulty === "normal") return logic.solved;
  if (puzzle.difficulty === "hard") return !singles.solved;
  return !logic.solved;
}

export function randomPlacement(size: number, rng: Rng): number[] | null {
  const used = Array(size).fill(false);
  const place = Array<number>(size).fill(-1);
  const search = (row: number): boolean => {
    if (row === size) return true;
    for (const col of shuffle(
      Array.from({ length: size }, (_, index) => index),
      rng,
    )) {
      if (used[col]) continue;
      if (row > 0 && Math.abs(place[row - 1]! - col) <= 1) continue;
      used[col] = true;
      place[row] = col;
      if (search(row + 1)) return true;
      used[col] = false;
    }
    return false;
  };
  return search(0) ? place : null;
}

export function growRegions(
  size: number,
  cats: readonly number[],
  rng: Rng,
  style: "compact" | "wild",
): number[] | null {
  const region = Array<number>(size * size).fill(-1);
  const sizes = Array<number>(size).fill(0);
  for (let row = 0; row < size; row += 1) {
    region[row * size + cats[row]!] = row;
    sizes[row] = 1;
  }
  let unfilled = size * size - size;
  while (unfilled > 0) {
    const options: { index: number; regs: number[] }[] = [];
    for (let index = 0; index < region.length; index += 1) {
      if (region[index]! >= 0) continue;
      const row = Math.floor(index / size);
      const col = index % size;
      const regs: number[] = [];
      for (const [dr, dc] of DIRS) {
        const rr = row + dr;
        const cc = col + dc;
        if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
        const id = region[rr * size + cc]!;
        if (id >= 0 && !regs.includes(id)) regs.push(id);
      }
      if (regs.length > 0) options.push({ index, regs });
    }
    if (options.length === 0) return null;
    let pick = options[rng.int(options.length)]!;
    if (style === "compact") {
      let best = Infinity;
      const pool: { index: number; regs: number[] }[] = [];
      for (const option of options) {
        const score = Math.min(...option.regs.map((id) => sizes[id]!));
        if (score < best) {
          best = score;
          pool.length = 0;
          pool.push(option);
        } else if (score === best) pool.push(option);
      }
      pick = pool[rng.int(pool.length)]!;
    }
    const reg =
      style === "compact"
        ? pick.regs.reduce((a, b) => (sizes[a]! <= sizes[b]! ? a : b))
        : pick.regs[rng.int(pick.regs.length)]!;
    region[pick.index] = reg;
    sizes[reg] = (sizes[reg] ?? 0) + 1;
    unfilled -= 1;
  }
  return region;
}

export function permuteRegions(size: number, regions: readonly number[], rng: Rng): number[] {
  const order = shuffle(
    Array.from({ length: size }, (_, index) => index),
    rng,
  );
  return regions.map((id) => order[id]!);
}

export function regionsAreConnected(size: number, regions: readonly number[]): boolean {
  const sizes = Array(size).fill(0);
  for (const id of regions) {
    if (id < 0 || id >= size) return false;
    sizes[id] += 1;
  }
  if (sizes.some((count) => count === 0)) return false;
  const visited = Array(regions.length).fill(false);
  const seen = Array(size).fill(false);
  for (let start = 0; start < regions.length; start += 1) {
    const id = regions[start]!;
    if (seen[id]) continue;
    seen[id] = true;
    let count = 0;
    const stack = [start];
    visited[start] = true;
    while (stack.length > 0) {
      const index = stack.pop()!;
      count += 1;
      const row = Math.floor(index / size);
      const col = index % size;
      for (const [dr, dc] of DIRS) {
        const rr = row + dr;
        const cc = col + dc;
        if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
        const next = rr * size + cc;
        if (visited[next] || regions[next] !== id) continue;
        visited[next] = true;
        stack.push(next);
      }
    }
    if (count !== sizes[id]) return false;
  }
  return true;
}

function pickGivens(count: number, catCells: readonly number[], rng: Rng): number[] {
  if (count <= 0) return [];
  return shuffle(catCells, rng).slice(0, count);
}

/** Quick unique puzzle, skipping the human-solver filter. Used as a last resort. */
export function generateUnique(spec: GenerateSpec, seed: number): Puzzle | null {
  const attempt = attemptRaw(spec, seed);
  return attempt;
}

function attemptRaw(spec: GenerateSpec, seed: number): Puzzle | null {
  const rng = mulberry32(seed);
  const cats = randomPlacement(spec.size, rng);
  if (!cats) return null;
  const grown = growRegions(spec.size, cats, rng, spec.style);
  if (!grown) return null;
  const regions = permuteRegions(spec.size, grown, rng);
  if (!regionsAreConnected(spec.size, regions)) return null;
  const catCells = cats.map((col, row) => row * spec.size + col);
  const givens = pickGivens(spec.givens, catCells, rng);
  const counted = countSolutions(spec.size, regions, givens, 2);
  if (counted.count !== 1 || !counted.solution) return null;
  return {
    id: `random-${spec.difficulty}-${seed}`,
    difficulty: spec.difficulty,
    level: 0,
    size: spec.size,
    regions,
    givens,
    solution: counted.solution,
  };
}
