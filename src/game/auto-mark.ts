import type { CellUser, Puzzle } from "./types.ts";

export type MarkChange = { index: number; prev: CellUser; next: CellUser };

/** Empty cells that a cat on `index` rules out: its row, column, color, and the 8 around it. */
export function autoMarks(puzzle: Puzzle, user: readonly CellUser[], index: number): MarkChange[] {
  const size = puzzle.size;
  const row = Math.floor(index / size);
  const col = index % size;
  const region = puzzle.regions[index];
  const given = new Set(puzzle.givens);
  const out: MarkChange[] = [];
  user.forEach((cell, other) => {
    if (other === index || cell !== "empty" || given.has(other)) return;
    const r = Math.floor(other / size);
    const c = other % size;
    if (r === row || c === col || puzzle.regions[other] === region || (Math.abs(r - row) <= 1 && Math.abs(c - col) <= 1)) {
      out.push({ index: other, prev: "empty", next: "mark" });
    }
  });
  return out;
}

/**
 * The board a puzzle starts from: empty, or with × on every cell the fixed
 * cats already rule out. These ×s are the starting position, not a move, so
 * undo never removes them.
 */
export function startingBoard(puzzle: Puzzle, markGivens: boolean): CellUser[] {
  const board: CellUser[] = Array.from({ length: puzzle.size * puzzle.size }, () => "empty");
  if (!markGivens) return board;
  for (const given of puzzle.givens) {
    for (const change of autoMarks(puzzle, board, given)) board[change.index] = change.next;
  }
  return board;
}

/** True when `user` is one of the boards a puzzle can start from (with or without the fixed-cat ×s). */
export function isStartingBoard(puzzle: Puzzle, user: readonly CellUser[]): boolean {
  const same = (board: readonly CellUser[]) => board.length === user.length && board.every((cell, i) => cell === user[i]);
  return same(startingBoard(puzzle, false)) || same(startingBoard(puzzle, true));
}
