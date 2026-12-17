import type { Puzzle } from "./types.ts";

type MapCell = (row: number, col: number, size: number) => [number, number];

const ORIENTATIONS: MapCell[] = [
  (row, col, size) => [row % size, col],
  (row, col, size) => [col, size - 1 - row],
  (row, col, size) => [size - 1 - row, size - 1 - col],
  (row, col, size) => [size - 1 - col, row],
  (row, col, size) => [row, size - 1 - col],
  (row, col, size) => [size - 1 - row, col],
  (row, col, size) => [col, row % size],
  (row, col, size) => [size - 1 - col, size - 1 - row],
];

export const ORIENTATION_COUNT = ORIENTATIONS.length;

/**
 * The same puzzle turned or mirrored (kind 0–7, 0 = as it is). Every rule is symmetric under
 * these, so it has the same answer and needs the same techniques; only the order a solver meets
 * the cells in changes.
 */
export function orientPuzzle(puzzle: Puzzle, kind: number): Puzzle {
  const map = ORIENTATIONS[kind % ORIENTATIONS.length]!;
  const { size } = puzzle;
  const move = (index: number) => {
    const [row, col] = map(Math.floor(index / size), index % size, size);
    return row * size + col;
  };
  const regions = Array<number>(puzzle.regions.length);
  puzzle.regions.forEach((region, index) => (regions[move(index)] = region));
  const solution = Array<number>(size);
  puzzle.solution.forEach((col, row) => {
    const cell = move(row * size + col);
    solution[Math.floor(cell / size)] = cell % size;
  });
  return { ...puzzle, regions, givens: puzzle.givens.map(move).sort((a, b) => a - b), solution };
}

/** Identity of a puzzle ignoring rotation, reflection, and region renumbering. */
export function canonicalKey(puzzle: Pick<Puzzle, "size" | "regions" | "givens">): string {
  let best = "";
  for (const map of ORIENTATIONS) {
    const key = signature(puzzle.size, puzzle.regions, puzzle.givens, map);
    if (best === "" || key < best) best = key;
  }
  return best;
}

function signature(size: number, regions: readonly number[], givens: readonly number[], map: MapCell): string {
  const oriented = Array<number>(regions.length);
  for (let index = 0; index < regions.length; index += 1) {
    const row = Math.floor(index / size);
    const col = index % size;
    const [nextRow, nextCol] = map(row, col, size);
    oriented[nextRow * size + nextCol] = regions[index]!;
  }
  const labels = new Map<number, number>();
  const relabeled = oriented.map((id) => {
    const existing = labels.get(id);
    if (existing !== undefined) return existing;
    const next = labels.size;
    labels.set(id, next);
    return next;
  });
  const movedGivens = givens
    .map((index) => {
      const row = Math.floor(index / size);
      const col = index % size;
      const [nextRow, nextCol] = map(row, col, size);
      return nextRow * size + nextCol;
    })
    .sort((a, b) => a - b);
  return `${relabeled.join(",")}#${movedGivens.join(",")}`;
}

/**
 * The catalog hash of a 番外 board (normal-201…, scripts/gen/build-extra.ts): a short digest of
 * its canonical key instead of the key itself. Saves, clears and stats only compare hashes, so a
 * short one works the same, and it keeps catalog-index.json (in the entry chunk) small as the
 * chapter grows toward 1000 levels. "x" + 16 hex letters never looks like an older hash, which
 * starts with a digit. Two 32-bit FNV-1a passes with different seeds: 64 bits.
 */
export function shortHash(key: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x5bd1e995;
  for (let index = 0; index < key.length; index += 1) {
    const code = key.charCodeAt(index);
    a = Math.imul(a ^ code, 0x01000193);
    b = Math.imul(b ^ code, 0x01000193) ^ (b >>> 13);
  }
  return `x${(a >>> 0).toString(16).padStart(8, "0")}${(b >>> 0).toString(16).padStart(8, "0")}`;
}
