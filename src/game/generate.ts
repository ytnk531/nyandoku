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
  style: "compact" | "wild" | "skew" | "blob" | "chunk";
  minRegion: number;
  maxRegion: number;
};

export const SPECS: Record<Difficulty, GenerateSpec> = {
  normal: { difficulty: "normal", size: 6, givens: 1, style: "skew", minRegion: 1, maxRegion: 36 },
  hard: { difficulty: "hard", size: 8, givens: 1, style: "skew", minRegion: 1, maxRegion: 64 },
  ultra: { difficulty: "ultra", size: 9, givens: 0, style: "skew", minRegion: 1, maxRegion: 81 },
};

export type Attempt = {
  puzzle: Puzzle | null;
  reason: string;
};

export function attemptPuzzle(spec: GenerateSpec, seed: number, level = 0): Attempt {
  const rng = mulberry32(seed);
  const cats = randomPlacement(spec.size, rng);
  if (!cats) return { puzzle: null, reason: "placement" };

  const grown = growRegions(spec.size, cats, rng, spec.style, spec.minRegion);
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
  if (puzzle.difficulty === "normal") {
    if (!singles.solved) return false;
  } else if (singles.solved) {
    return false;
  }
  const deep = tracePuzzle(puzzle, { locks: true, contradiction: true });
  return deep.solved && !deep.contradicted;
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
  style: "compact" | "wild" | "skew" | "blob" | "chunk",
  regionFloor = 1,
): number[] | null {
  const region = Array<number>(size * size).fill(-1);
  const sizes = Array<number>(size).fill(0);
  for (let row = 0; row < size; row += 1) {
    region[row * size + cats[row]!] = row;
    sizes[row] = 1;
  }
  const budgets =
    style === "skew" || style === "blob" || style === "chunk"
      ? skewedBudgets(size, rng, style === "blob" ? 2.4 : style === "chunk" ? 1.4 : 1.7, Math.max(style === "chunk" ? 3 : 1, regionFloor))
      : null;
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
    if (style === "blob" && budgets) {
      let best = -Infinity;
      const pool: { index: number; regs: number[] }[] = [];
      for (const option of options) {
        const row = Math.floor(option.index / size);
        const col = option.index % size;
        for (const id of option.regs) {
          let attached = 0;
          for (const [dr, dc] of DIRS) {
            const rr = row + dr;
            const cc = col + dc;
            if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
            if (region[rr * size + cc] === id) attached += 1;
          }
          const score = (budgets[id]! - sizes[id]!) * 3 + attached * 4;
          if (score > best) {
            best = score;
            pool.length = 0;
            pool.push(option);
          } else if (score === best) pool.push(option);
        }
      }
      pick = pool[rng.int(pool.length)]!;
    }
    if ((style === "skew" || style === "chunk") && budgets) {
      let best = -Infinity;
      const pool: { index: number; regs: number[] }[] = [];
      for (const option of options) {
        const score = Math.max(...option.regs.map((id) => budgets[id]! - sizes[id]!));
        if (score > best) {
          best = score;
          pool.length = 0;
          pool.push(option);
        } else if (score === best) pool.push(option);
      }
      pick = pool[rng.int(pool.length)]!;
    }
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
        : style === "skew" || style === "chunk"
          ? pick.regs.reduce((a, b) => ((budgets![a]! - sizes[a]!) >= (budgets![b]! - sizes[b]!) ? a : b))
          : style === "blob"
            ? pick.regs.reduce((a, b) => {
                const row = Math.floor(pick.index / size);
                const col = pick.index % size;
                const attached = (id: number) =>
                  DIRS.reduce((count, [dr, dc]) => {
                    const rr = row + dr;
                    const cc = col + dc;
                    if (rr < 0 || cc < 0 || rr >= size || cc >= size) return count;
                    return region[rr * size + cc] === id ? count + 1 : count;
                  }, 0);
                const score = (id: number) => (budgets![id]! - sizes[id]!) * 3 + attached(id) * 4;
                return score(a) >= score(b) ? a : b;
              })
            : pick.regs[rng.int(pick.regs.length)]!;
    region[pick.index] = reg;
    sizes[reg] = (sizes[reg] ?? 0) + 1;
    unfilled -= 1;
  }
  return region;
}

/** The original puzzles almost always have zero or one single-cell region. */
export const SINGLETON_CAP = 1;

export function singletonCount(regions: readonly number[]): number {
  const sizes = new Map<number, number>();
  for (const id of regions) sizes.set(id, (sizes.get(id) ?? 0) + 1);
  let count = 0;
  for (const size of sizes.values()) if (size === 1) count += 1;
  return count;
}

/**
 * Give a single-cell region one neighboring cell from a region of 3 or more.
 * Stops once the board is within the cap. When `requireUnique` is set, a
 * steal that creates a second solution is undone.
 */
function trimSingletons(size: number, regions: number[], cats: readonly number[], requireUnique: boolean): boolean {
  for (let guard = 0; guard < size * 2 && singletonCount(regions) > SINGLETON_CAP; guard += 1) {
    if (!stealForSingleton(size, regions, cats, requireUnique)) return false;
  }
  return singletonCount(regions) <= SINGLETON_CAP;
}

function stealForSingleton(size: number, regions: number[], cats: readonly number[], requireUnique: boolean): boolean {
  const sizes = Array(size).fill(0);
  for (const id of regions) sizes[id] += 1;
  const homes: number[] = [];
  for (let index = 0; index < regions.length; index += 1) {
    if (sizes[regions[index]!] === 1) homes.push(index);
  }
  const options: { home: number; index: number }[] = [];
  for (const home of homes) {
    const row = Math.floor(home / size);
    const col = home % size;
    for (const [dr, dc] of DIRS) {
      const rr = row + dr;
      const cc = col + dc;
      if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
      const index = rr * size + cc;
      const donor = regions[index]!;
      if (sizes[donor]! < 3 || cats[rr] === cc) continue;
      options.push({ home, index });
    }
  }
  options.sort((a, b) => sizes[regions[b.index]!]! - sizes[regions[a.index]!]!);
  for (const option of options) {
    const previous = regions[option.index]!;
    regions[option.index] = regions[option.home]!;
    const connected = regionsAreConnected(size, regions) && keepsOurCats(size, regions, cats);
    const unique =
      !requireUnique ||
      (() => {
        const found = countSolutions(size, regions, [], 2);
        return found.count === 1 && !!found.solution && found.solution.every((col, row) => col === cats[row]);
      })();
    if (connected && unique) return true;
    regions[option.index] = previous;
  }
  return false;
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

function skewedBudgets(size: number, rng: Rng, power = 1.7, floor = 1): number[] {
  const weights = Array.from({ length: size }, () => rng.next() ** power + 0.04);
  const sum = weights.reduce((total, weight) => total + weight, 0);
  const cells = size * size;
  const budgets = weights.map((weight) => Math.max(floor, Math.round((weight / sum) * cells)));
  let drift = cells - budgets.reduce((total, budget) => total + budget, 0);
  let guard = 0;
  while (drift !== 0 && guard < cells * 8) {
    guard += 1;
    const index = rng.int(size);
    if (drift > 0) {
      budgets[index] = (budgets[index] ?? floor) + 1;
      drift -= 1;
    } else if ((budgets[index] ?? floor) > floor) {
      budgets[index] = (budgets[index] ?? floor) - 1;
      drift += 1;
    }
  }
  return budgets;
}

function keepsOurCats(size: number, regions: readonly number[], cats: readonly number[]): boolean {
  const seen = new Set(cats.map((col, row) => regions[row * size + col]));
  return seen.size === size;
}

function paintCells(size: number, regions: number[], cats: readonly number[], cells: readonly number[], region: number): boolean {
  const snapshot = cells.map((cell) => regions[cell]!);
  for (const cell of cells) regions[cell] = region;
  if (!keepsOurCats(size, regions, cats) || !regionsAreConnected(size, regions)) {
    cells.forEach((cell, offset) => {
      regions[cell] = snapshot[offset]!;
    });
    return false;
  }
  return true;
}

/** Pull an alternate cat into another region. Tries each neighboring region, then a short path. */
function absorbImpostor(size: number, regions: number[], cats: readonly number[], index: number): boolean {
  const row = Math.floor(index / size);
  const col = index % size;
  if (cats[row] === col) return false;
  const home = regions[index]!;
  const neighbors: number[] = [];
  for (const [dr, dc] of DIRS) {
    const rr = row + dr;
    const cc = col + dc;
    if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
    const region = regions[rr * size + cc]!;
    if (region !== home && !neighbors.includes(region)) neighbors.push(region);
  }
  for (const region of neighbors) {
    if (paintCells(size, regions, cats, [index], region)) return true;
  }
  if (neighbors.length > 0) return false;
  const queue = [index];
  const previous = new Map<number, number>([[index, -1]]);
  while (queue.length > 0) {
    const current = queue.shift()!;
    const r = Math.floor(current / size);
    const c = current % size;
    for (const [dr, dc] of DIRS) {
      const rr = r + dr;
      const cc = c + dc;
      if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
      const next = rr * size + cc;
      if (previous.has(next)) continue;
      const region = regions[next]!;
      if (region !== home) {
        const path: number[] = [];
        let cursor = current;
        while (cursor >= 0) {
          path.push(cursor);
          cursor = previous.get(cursor)!;
        }
        if (paintCells(size, regions, cats, path, region)) return true;
        continue;
      }
      if (cats[rr] === cc) continue;
      previous.set(next, current);
      queue.push(next);
    }
  }
  return false;
}

/**
 * Break extra solutions by moving a cat from an alternate answer into a
 * neighboring region. The intended answer stays put.
 */
export function repairToUnique(size: number, regions: readonly number[], cats: readonly number[], rounds = 40): number[] | null {
  const current = regions.slice();
  const matches = (cols: readonly number[]) => cols.every((col, row) => col === cats[row]);
  for (let round = 0; round < rounds; round += 1) {
    const found = countSolutions(size, current, [], 2);
    if (found.count === 0 || !found.solution) return null;
    if (found.count === 1) {
      if (!matches(found.solution)) return null;
      return trimSingletons(size, current, cats, true) ? current : null;
    }
    const alternate = found.other && !matches(found.other) ? found.other : !matches(found.solution) ? found.solution : null;
    if (!alternate) return null;
    const impostors: number[] = [];
    for (let row = 0; row < size; row += 1) {
      if (alternate[row] !== cats[row]) impostors.push(row * size + alternate[row]!);
    }
    let moved = false;
    for (const index of impostors) {
      if (absorbImpostor(size, current, cats, index)) {
        moved = true;
        break;
      }
    }
    if (!moved) return null;
  }
  const found = countSolutions(size, current, [], 2);
  if (found.count === 1 && found.solution && matches(found.solution) && trimSingletons(size, current, cats, true)) return current;
  return null;
}

/** Move one border cell to a neighboring region, keeping a unique solution. */
export function nudgePuzzle(puzzle: Puzzle, rng: Rng): Puzzle | null {
  return borderNeighbors(puzzle, rng, 1, 12)[0] ?? null;
}

/** Unique boards reached by moving a single border cell. */
export function borderNeighbors(puzzle: Puzzle, rng: Rng, limit: number, attemptCap = limit * 8): Puzzle[] {
  const { size, regions, givens } = puzzle;
  const moves: { index: number; to: number }[] = [];
  for (let index = 0; index < regions.length; index += 1) {
    const row = Math.floor(index / size);
    const col = index % size;
    const home = regions[index]!;
    for (const [dr, dc] of DIRS) {
      const rr = row + dr;
      const cc = col + dc;
      if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
      const other = regions[rr * size + cc]!;
      if (other !== home) moves.push({ index, to: other });
    }
  }
  const found: Puzzle[] = [];
  let attempts = 0;
  for (const move of shuffle(moves, rng)) {
    if (found.length >= limit || attempts >= attemptCap) break;
    attempts += 1;
    const next = regions.slice();
    next[move.index] = move.to;
    if (!regionsAreConnected(size, next)) continue;
    const counted = countSolutions(size, next, givens, 2);
    if (counted.count !== 1 || !counted.solution) continue;
    const onSolution = givens.every((index) => counted.solution![Math.floor(index / size)] === index % size);
    if (!onSolution) continue;
    const seen = new Set(counted.solution.map((col, row) => next[row * size + col]));
    if (seen.size !== size) continue;
    const beforeOnes = singletonCount(regions);
    const afterOnes = singletonCount(next);
    if (afterOnes > beforeOnes || afterOnes > SINGLETON_CAP) continue;
    found.push({ ...puzzle, regions: next, solution: counted.solution });
  }
  return found;
}

function pickGivens(count: number, catCells: readonly number[], rng: Rng): number[] {
  if (count <= 0) return [];
  return shuffle(catCells, rng).slice(0, count);
}

/** Grow regions, then break every extra answer. Used when a target tier is rare. */
export function generateRepaired(spec: GenerateSpec, seed: number, rounds = 16): Puzzle | null {
  const rng = mulberry32(seed >>> 0);
  const placement = randomPlacement(spec.size, rng);
  if (!placement) return null;
  const grown = growRegions(spec.size, placement, rng, spec.style, spec.minRegion);
  if (!grown) return null;
  const repaired = repairToUnique(spec.size, grown, placement, rounds);
  if (!repaired) return null;
  const regions = permuteRegions(spec.size, repaired, rng);
  const catCells = placement.map((col, row) => row * spec.size + col);
  const givens = pickGivens(spec.givens, catCells, rng);
  const onSolution = givens.every((index) => placement[Math.floor(index / spec.size)] === index % spec.size);
  if (!onSolution) return null;
  return {
    id: `${spec.difficulty}-0`,
    difficulty: spec.difficulty,
    level: 0,
    size: spec.size,
    regions,
    givens,
    solution: placement,
  };
}

export function generateUnique(spec: GenerateSpec, seed: number): Puzzle | null {
  const attempt = attemptRaw(spec, seed);
  return attempt;
}

function attemptRaw(spec: GenerateSpec, seed: number): Puzzle | null {
  const rng = mulberry32(seed);
  const cats = randomPlacement(spec.size, rng);
  if (!cats) return null;
  const grown = growRegions(spec.size, cats, rng, spec.style, spec.minRegion);
  if (!grown) return null;
  const regions = permuteRegions(spec.size, grown, rng);
  if (!regionsAreConnected(spec.size, regions)) return null;
  const catCells = cats.map((col, row) => row * spec.size + col);
  const givens = pickGivens(spec.givens, catCells, rng);
  const counted = countSolutions(spec.size, regions, givens, 2);
  if (counted.count !== 1 || !counted.solution) return null;
  if (!trimSingletons(spec.size, regions, counted.solution, true)) return null;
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
