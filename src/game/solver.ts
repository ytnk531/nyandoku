export type SolveResult = {
  count: number;
  solution: number[] | null;
  /** A second solution, when the search was asked for more than one. */
  other: number[] | null;
};

/**
 * Count non-touching placements: one cat per row, column, and region.
 * Stops once `limit` solutions are found.
 *
 * Rows are filled most-constrained first (the first row with the fewest places), columns left to
 * right, so solutions come out in a fixed order: generators that read `solution` and `other` get
 * the same boards from the same seed. Places are bit masks over columns. Before branching, every
 * open column and color must still have a place in some open row; a dead end there is cut at
 * once. That cut only drops branches with no solution, so it never changes the order.
 */
export function countSolutions(
  size: number,
  regions: readonly number[],
  givens: readonly number[],
  limit = 2,
): SolveResult {
  if (givensConflict(size, regions, givens)) return { count: 0, solution: null, other: null };

  const full = (1 << size) - 1;
  // regionCols[row * size + region]: columns of that row painted in that region.
  const regionCols = new Int32Array(size * size);
  for (let index = 0; index < regions.length; index += 1) {
    const row = Math.floor(index / size);
    regionCols[row * size + regions[index]!]! |= 1 << (index % size);
  }
  const placedCol = Array<number>(size).fill(-1);
  const rowOpen = Array(size).fill(true);
  const regionUsed = Array(size).fill(false);
  /** Columns closed in each row by used regions. */
  const regionBlocked = new Int32Array(size);
  let colUsed = 0;

  const markRegion = (region: number, on: boolean) => {
    regionUsed[region] = on;
    for (let row = 0; row < size; row += 1) regionBlocked[row]! ^= regionCols[row * size + region]!;
  };
  for (const index of givens) {
    const row = Math.floor(index / size);
    const col = index % size;
    colUsed |= 1 << col;
    markRegion(regions[index]!, true);
    placedCol[row] = col;
    rowOpen[row] = false;
  }

  let count = 0;
  let solution: number[] | null = null;
  let other: number[] | null = null;
  const cand = new Int32Array(size);

  const near = (row: number): number => {
    let mask = 0;
    for (const other of [row - 1, row + 1]) {
      if (other < 0 || other >= size) continue;
      const col = placedCol[other]!;
      if (col >= 0) mask |= (7 << col) >> 1;
    }
    return mask;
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
    let bestCount = 0;
    let reach = 0;
    for (let row = 0; row < size; row += 1) {
      if (!rowOpen[row]) continue;
      const mask = full & ~colUsed & ~regionBlocked[row]! & ~near(row);
      if (mask === 0) return;
      cand[row] = mask;
      reach |= mask;
      const found = popcount(mask);
      if (bestRow < 0 || found < bestCount) {
        bestRow = row;
        bestCount = found;
      }
    }
    if (bestRow < 0) return;
    // Every open column and color still needs a place somewhere.
    if ((reach | colUsed) !== full) return;
    for (let region = 0; region < size; region += 1) {
      if (regionUsed[region]) continue;
      let open = false;
      for (let row = 0; row < size && !open; row += 1) {
        if (rowOpen[row] && (cand[row]! & regionCols[row * size + region]!) !== 0) open = true;
      }
      if (!open) return;
    }

    const row = bestRow;
    let mask = cand[row]!;
    rowOpen[row] = false;
    while (mask !== 0) {
      const bit = mask & -mask;
      mask ^= bit;
      const col = 31 - Math.clz32(bit);
      const region = regions[row * size + col]!;
      colUsed |= bit;
      markRegion(region, true);
      placedCol[row] = col;
      search(remaining - 1);
      placedCol[row] = -1;
      markRegion(region, false);
      colUsed &= ~bit;
      if (count >= limit) break;
    }
    rowOpen[row] = true;
  };

  search(size - givens.length);
  return { count, solution, other };
}

function popcount(value: number): number {
  let bits = value - ((value >>> 1) & 0x55555555);
  bits = (bits & 0x33333333) + ((bits >>> 2) & 0x33333333);
  return (((bits + (bits >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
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

/**
 * Whether a board whose only answer was `solution` still has that one answer after `cells`
 * changed color. When no changed cell holds a cat of that answer, the answer still fits, and any
 * other answer must put a cat on a changed cell: one that does not would have fitted before the
 * change too. So it is enough to look for an answer with a cat forced on each changed cell in
 * turn, which is far quicker than counting from scratch. Otherwise it counts in full.
 */
export function stillUniqueAfterRecolor(
  size: number,
  regions: readonly number[],
  givens: readonly number[],
  solution: readonly number[],
  cells: readonly number[],
): boolean {
  if (cells.some((cell) => solution[Math.floor(cell / size)] === cell % size)) {
    const counted = countSolutions(size, regions, givens, 2);
    return counted.count === 1 && !!counted.solution && counted.solution.every((col, row) => col === solution[row]);
  }
  return cells.every((cell) => countSolutions(size, regions, [...givens, cell], 1).count === 0);
}
