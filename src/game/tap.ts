import type { CellUser } from "./types.ts";

/** A second tap on the same cell inside this window replaces the first tap. */
export const DOUBLE_TAP_MS = 300;

export const STARTING_LIVES = 3;

export type TapCount = 1 | 2;

/**
 * One row of the tap table. The double-tap result is always taken from the
 * cell as it was before the first tap, not from the mark shown in between.
 */
const TAP_TABLE: Record<CellUser, Record<TapCount, CellUser>> = {
  empty: { 1: "mark", 2: "cat" },
  mark: { 1: "empty", 2: "cat" },
  cat: { 1: "mark", 2: "empty" },
};

export function tapResult(cell: CellUser, taps: TapCount): CellUser {
  return TAP_TABLE[cell][taps];
}

export type SettledTap = {
  cell: CellUser;
  lives: number;
  lostLife: boolean;
};

/**
 * A confirmed tap. A wrong cat costs one life and leaves a mark.
 * Marks never cost a life. Lives are not part of the undo step.
 */
export function settleTap(before: CellUser, taps: TapCount, lives: number, wrongCat: boolean): SettledTap {
  const placed = tapResult(before, taps);
  if (placed === "cat" && wrongCat) {
    const next = Math.max(0, lives - 1);
    return { cell: "mark", lives: next, lostLife: true };
  }
  return { cell: placed, lives, lostLife: false };
}

export function livesIn(record: { lives?: number; mistakes?: number }): number {
  if (typeof record.lives === "number" && record.lives >= 0 && record.lives <= STARTING_LIVES) return Math.floor(record.lives);
  const spent = typeof record.mistakes === "number" && record.mistakes > 0 ? record.mistakes : 0;
  return Math.max(0, STARTING_LIVES - spent);
}

/**
 * Wrong cats on this board so far. Since a game over can continue on the same board, lives
 * refill while mistakes keep counting, so the stored count wins when it is the larger one.
 */
export function mistakesIn(record: { lives?: number; mistakes?: number }): number {
  const fromLives = STARTING_LIVES - livesIn(record);
  const stored = typeof record.mistakes === "number" && record.mistakes > 0 ? Math.floor(record.mistakes) : 0;
  return Math.max(fromLives, stored);
}
