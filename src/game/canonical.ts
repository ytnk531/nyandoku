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
