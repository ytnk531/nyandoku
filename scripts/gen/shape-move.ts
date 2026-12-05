import { regionsAreConnected } from "../../src/game/generate.ts";
import { DIRS, regionShape } from "../../src/game/opening.ts";
import { countSolutions } from "../../src/game/solver.ts";
import type { Puzzle } from "../../src/game/types.ts";

/** Give the forced cell's region one more candidate, without moving the answer. */
export function widenForced(puzzle: Puzzle, index: number, minRegion: number): Puzzle | null {
  const size = puzzle.size;
  const regions = puzzle.regions.slice();
  const home = regions[index]!;
  const sizes = Array(size).fill(0);
  for (const id of regions) sizes[id] += 1;
  const row = Math.floor(index / size);
  const col = index % size;
  for (const [dr, dc] of DIRS) {
    const rr = row + dr;
    const cc = col + dc;
    if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
    const next = rr * size + cc;
    const donor = regions[next]!;
    if (donor === home || puzzle.solution[rr] === cc) continue;
    if ((sizes[donor] ?? 0) <= Math.max(2, minRegion)) continue;
    regions[next] = home;
    if (!regionsAreConnected(size, regions)) {
      regions[next] = donor;
      continue;
    }
    const counted = countSolutions(size, regions, puzzle.givens, 2);
    if (counted.count !== 1 || !counted.solution || counted.solution.some((value, r) => value !== puzzle.solution[r])) {
      regions[next] = donor;
      continue;
    }
    return { ...puzzle, regions, solution: counted.solution };
  }
  return null;
}

/**
 * Grow every region up to `minRegion` and break a short straight line
 * by taking a neighbor. The answer and uniqueness stay put.
 */
export function restoreShape(puzzle: Puzzle, minRegion: number, rounds = 48): Puzzle | null {
  return finishShape(puzzle, minRegion, rounds, false) ?? finishShape(puzzle, minRegion, rounds, true);
}

function finishShape(puzzle: Puzzle, minRegion: number, rounds: number, allowPath: boolean): Puzzle | null {
  let current = puzzle;
  for (let round = 0; round < rounds; round += 1) {
    const shape = regionShape(current.size, current.regions);
    if (shape.min >= minRegion && shape.tiny === 0 && shape.shortStraight === 0) return current;
    const home = needyRegion(current, minRegion);
    if (home === null) return null;
    const next = stealOnto(current, home, minRegion, allowPath);
    if (!next) return null;
    current = next;
  }
  const shape = regionShape(current.size, current.regions);
  return shape.min >= minRegion && shape.tiny === 0 && shape.shortStraight === 0 ? current : null;
}

function needyRegion(puzzle: Puzzle, minRegion: number): number | null {
  const size = puzzle.size;
  const lists = Array.from({ length: size }, () => [] as number[]);
  puzzle.regions.forEach((id, index) => lists[id]?.push(index));
  let short: number | null = null;
  for (let id = 0; id < size; id += 1) {
    const list = lists[id] ?? [];
    if (list.length < minRegion || list.length <= 2) return id;
    if (list.length <= 4 && lineOf(size, list)) short = id;
  }
  return short;
}

function lineOf(size: number, cells: readonly number[]): boolean {
  const rows = new Set<number>();
  const cols = new Set<number>();
  for (const index of cells) {
    rows.add(Math.floor(index / size));
    cols.add(index % size);
  }
  return rows.size === 1 || cols.size === 1;
}

function stealOnto(puzzle: Puzzle, home: number, minRegion: number, allowPath: boolean): Puzzle | null {
  const direct = paintSteal(puzzle, home, minRegion, neighborCells(puzzle, home, minRegion));
  if (direct || !allowPath) return direct;
  return paintSteal(puzzle, home, minRegion, pathCells(puzzle, home, minRegion));
}

function neighborCells(puzzle: Puzzle, home: number, minRegion: number): number[] {
  const size = puzzle.size;
  const sizes = sizesOf(puzzle);
  const cells = cellsOf(puzzle, home);
  const rows = new Set(cells.map((cell) => Math.floor(cell / size)));
  const cols = new Set(cells.map((cell) => cell % size));
  const straight = rows.size === 1 || cols.size === 1;
  const found: { index: number; off: boolean }[] = [];
  for (const index of cells) {
    const row = Math.floor(index / size);
    const col = index % size;
    for (const [dr, dc] of DIRS) {
      const rr = row + dr;
      const cc = col + dc;
      if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
      const next = rr * size + cc;
      const donor = puzzle.regions[next]!;
      if (donor === home || puzzle.solution[rr] === cc) continue;
      if ((sizes[donor] ?? 0) <= minRegion) continue;
      if (found.some((item) => item.index === next)) continue;
      const off = straight && (rows.size === 1 ? rr !== row : cc !== col);
      found.push({ index: next, off });
    }
  }
  found.sort((a, b) => Number(b.off) - Number(a.off));
  return found.map((item) => item.index);
}

/** Cells two steps out, so a tiny region can reach a large neighbor. */
function pathCells(puzzle: Puzzle, home: number, minRegion: number): number[][] {
  const size = puzzle.size;
  const sizes = sizesOf(puzzle);
  const paths: number[][] = [];
  for (const index of cellsOf(puzzle, home)) {
    const row = Math.floor(index / size);
    const col = index % size;
    for (const [dr, dc] of DIRS) {
      const rr = row + dr;
      const cc = col + dc;
      if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
      const mid = rr * size + cc;
      if (puzzle.regions[mid] === home || puzzle.solution[rr] === cc) continue;
      for (const [er, ec] of DIRS) {
        const tr = rr + er;
        const tc = cc + ec;
        if (tr < 0 || tc < 0 || tr >= size || tc >= size) continue;
        const tip = tr * size + tc;
        if (tip === index || puzzle.regions[tip] === home || puzzle.solution[tr] === tc) continue;
        const loss = new Map<number, number>();
        for (const cell of [mid, tip]) loss.set(puzzle.regions[cell]!, (loss.get(puzzle.regions[cell]!) ?? 0) + 1);
        let ok = true;
        for (const [id, count] of loss) {
          if ((sizes[id] ?? 0) - count < minRegion) ok = false;
        }
        if (ok) paths.push([mid, tip]);
      }
    }
  }
  return paths;
}

function paintSteal(puzzle: Puzzle, home: number, minRegion: number, takes: readonly (number | number[])[]): Puzzle | null {
  const size = puzzle.size;
  let tried = 0;
  for (const take of takes) {
    if (tried >= 24) return null;
    tried += 1;
    const cells = Array.isArray(take) ? take : [take];
    const before = sizesOf(puzzle);
    const regions = puzzle.regions.slice();
    for (const cell of cells) regions[cell] = home;
    const sizes = Array(size).fill(0);
    for (const id of regions) sizes[id] += 1;
    if (sizes.some((count) => count === 0)) continue;
    if (sizes.some((count, id) => id !== home && count < minRegion && count < (before[id] ?? 0))) continue;
    if (!regionsAreConnected(size, regions)) continue;
    const counted = countSolutions(size, regions, puzzle.givens, 2);
    if (counted.count !== 1 || !counted.solution || counted.solution.some((value, row) => value !== puzzle.solution[row])) continue;
    return { ...puzzle, regions, solution: counted.solution };
  }
  return null;
}

function cellsOf(puzzle: Puzzle, home: number): number[] {
  return puzzle.regions.flatMap((id, index) => (id === home ? [index] : []));
}

function sizesOf(puzzle: Puzzle): number[] {
  const sizes = Array(puzzle.size).fill(0);
  for (const id of puzzle.regions) sizes[id] += 1;
  return sizes;
}

/** Move one border cell to a neighbor when the solution stays unique. */
export function flipBorder(puzzle: Puzzle, index: number, minRegion: number): Puzzle | null {
  const size = puzzle.size;
  const regions = puzzle.regions.slice();
  const home = regions[index]!;
  const row = Math.floor(index / size);
  const col = index % size;
  if (puzzle.solution[row] === col) return null;
  const sizes = Array(size).fill(0);
  for (const id of regions) sizes[id] += 1;
  if ((sizes[home] ?? 0) <= minRegion) return null;
  for (const [dr, dc] of DIRS) {
    const rr = row + dr;
    const cc = col + dc;
    if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
    const donor = regions[rr * size + cc]!;
    if (donor === home) continue;
    regions[index] = donor;
    if (!regionsAreConnected(size, regions)) {
      regions[index] = home;
      continue;
    }
    const counted = countSolutions(size, regions, puzzle.givens, 2);
    if (counted.count === 1 && counted.solution && counted.solution.every((value, r) => value === puzzle.solution[r])) {
      return { ...puzzle, regions, solution: counted.solution };
    }
    regions[index] = home;
  }
  return null;
}
