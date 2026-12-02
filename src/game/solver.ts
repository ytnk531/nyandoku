export type SolveResult = {
  count: number;
  solution: number[] | null;
  /** A second solution, when the search was asked for more than one. */
  other: number[] | null;
};

/**
 * Count non-touching placements: one cat per row, column, and region.
 * Stops once `limit` solutions are found.
 */
export function countSolutions(
  size: number,
  regions: readonly number[],
  givens: readonly number[],
  limit = 2,
): SolveResult {
  if (givensConflict(size, regions, givens)) return { count: 0, solution: null, other: null };

  const colUsed = Array(size).fill(false);
  const regionUsed = Array(size).fill(false);
  const placedCol = Array<number>(size).fill(-1);
  const rowOpen = Array(size).fill(true);

  for (const index of givens) {
    const row = Math.floor(index / size);
    const col = index % size;
    colUsed[col] = true;
    regionUsed[regions[index]!] = true;
    placedCol[row] = col;
    rowOpen[row] = false;
  }

  let count = 0;
  let solution: number[] | null = null;
  let other: number[] | null = null;

  const candidatesFor = (row: number): number[] => {
    const found: number[] = [];
    for (let col = 0; col < size; col += 1) {
      if (colUsed[col]) continue;
      const region = regions[row * size + col]!;
      if (regionUsed[region]) continue;
      if (!clearsNeighbors(size, placedCol, row, col)) continue;
      found.push(col);
    }
    return found;
  };

  const search = (remaining: number) => {
    if (count >= limit) return;
    if (remaining === 0) {
      count += 1;
      if (!solution) solution = placedCol.slice();
      else if (!other) other = placedCol.slice();
      return;
    }

    let bestRow = -1;
    let best: number[] | null = null;
    for (let row = 0; row < size; row += 1) {
      if (!rowOpen[row]) continue;
      const cand = candidatesFor(row);
      if (cand.length === 0) return;
      if (!best || cand.length < best.length) {
        best = cand;
        bestRow = row;
        if (cand.length === 1) break;
      }
    }
    if (!best || bestRow < 0) return;

    rowOpen[bestRow] = false;
    for (const col of best) {
      const region = regions[bestRow * size + col]!;
      colUsed[col] = true;
      regionUsed[region] = true;
      placedCol[bestRow] = col;
      search(remaining - 1);
      placedCol[bestRow] = -1;
      regionUsed[region] = false;
      colUsed[col] = false;
      if (count >= limit) break;
    }
    rowOpen[bestRow] = true;
  };

  search(size - givens.length);
  return { count, solution, other };
}

function clearsNeighbors(size: number, placedCol: readonly number[], row: number, col: number): boolean {
  for (let other = 0; other < size; other += 1) {
    if (placedCol[other]! < 0) continue;
    if (Math.abs(other - row) > 1) continue;
    if (Math.abs(placedCol[other]! - col) <= 1) return false;
  }
  return true;
}

function givensConflict(size: number, regions: readonly number[], givens: readonly number[]): boolean {
  for (let i = 0; i < givens.length; i += 1) {
    for (let j = i + 1; j < givens.length; j += 1) {
      const a = givens[i]!;
      const b = givens[j]!;
      const ar = Math.floor(a / size);
      const ac = a % size;
      const br = Math.floor(b / size);
      const bc = b % size;
      if (ar === br || ac === bc) return true;
      if (regions[a] === regions[b]) return true;
      if (Math.max(Math.abs(ar - br), Math.abs(ac - bc)) <= 1) return true;
    }
  }
  return false;
}
