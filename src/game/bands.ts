import type { Difficulty } from "./types.ts";

/** One size band inside a difficulty. Counts follow the original ladder. */
export type Band = {
  difficulty: Difficulty;
  size: number;
  givens: number;
  /** Puzzles solved without a contradiction step. Normal bands are singles. */
  lock: number;
  /** Puzzles that need one contradiction step. */
  contra: number;
  seed: number;
};

export const BANDS: Band[] = [
  { difficulty: "normal", size: 6, givens: 1, lock: 15, contra: 0, seed: 11_000 },
  { difficulty: "normal", size: 7, givens: 1, lock: 35, contra: 0, seed: 21_000 },
  { difficulty: "hard", size: 8, givens: 1, lock: 3, contra: 7, seed: 31_000 },
  { difficulty: "hard", size: 9, givens: 1, lock: 8, contra: 12, seed: 41_000 },
  { difficulty: "hard", size: 11, givens: 1, lock: 27, contra: 68, seed: 51_000 },
  { difficulty: "ultra", size: 9, givens: 0, lock: 5, contra: 10, seed: 71_000 },
  { difficulty: "ultra", size: 10, givens: 0, lock: 1, contra: 24, seed: 81_000 },
  { difficulty: "ultra", size: 11, givens: 0, lock: 19, contra: 77, seed: 91_000 },
];

export type Slot = "lock" | "contra";

/** Spread the easier lock puzzles through the contradiction puzzles. */
export function interleave(lock: number, contra: number): Slot[] {
  if (lock === 0) return Array.from({ length: contra }, () => "contra");
  if (contra === 0) return Array.from({ length: lock }, () => "lock");
  const slots: Slot[] = [];
  let locks = 0;
  let contras = 0;
  while (locks < lock || contras < contra) {
    if (locks < lock && locks * contra <= contras * lock) {
      slots.push("lock");
      locks += 1;
    } else {
      slots.push("contra");
      contras += 1;
    }
  }
  return slots;
}

export function bandCount(band: Band): number {
  return band.lock + band.contra;
}
