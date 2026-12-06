import type { Puzzle } from "./types.ts";

/**
 * 今日の1問: one puzzle a day, the same all day, from the player's own comfort zone.
 *
 * It is a level the player already cleared near their frontier, turned or mirrored and
 * recoloured, so it plays like a new board with the quality and the technique of a ladder
 * level and is never a wall. It gives a reason to come back each day (the habit daily puzzle
 * games are built on) and a rest beat between the long levels of the later chapters.
 */

export const DAILY_PREFIX = "daily-";

/** Local calendar day, YYYY-MM-DD. A day starts at the player's own midnight. */
export function dayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function dailyId(day: string): string {
  return `${DAILY_PREFIX}${day}`;
}

export function isDailyId(id: string): boolean {
  return id.startsWith(DAILY_PREFIX);
}

/** The day before `day`, as a key. */
export function previousDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return dayKey(new Date(y, m - 1, d - 1));
}

/** FNV-1a: a small stable hash, so a day always maps to the same choice. */
export function hashString(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

/**
 * Where today's puzzle comes from: the player's latest cleared levels (up to 12 by ladder
 * step), so it sits just under where they play now. A new player gets the first levels.
 */
export function dailyPool(clearedSteps: readonly { id: string; step: number }[], firstSteps: readonly string[]): string[] {
  const latest = [...clearedSteps].sort((a, b) => b.step - a.step).slice(0, 12);
  return latest.length >= 3 ? latest.map((item) => item.id) : [...firstSteps];
}

export function pickSource(day: string, pool: readonly string[]): string | null {
  if (pool.length === 0) return null;
  return pool[hashString(`pick:${day}`) % pool.length]!;
}

/** One of the 8 turns and mirrors of the square, as a map of (row, col). */
function orient(kind: number, row: number, col: number, size: number): [number, number] {
  const last = size - 1;
  switch (kind % 8) {
    case 0:
      return [row, col];
    case 1:
      return [col, last - row];
    case 2:
      return [last - row, last - col];
    case 3:
      return [last - col, row];
    case 4:
      return [row, last - col];
    case 5:
      return [last - row, col];
    case 6:
      return [col, row];
    default:
      return [last - col, last - row];
  }
}

/**
 * The source puzzle turned (never left as it is) and with its colors shuffled. Every rule of
 * the game is symmetric under these, so the answer is still unique and needs the same moves.
 */
export function dailyPuzzle(day: string, source: Puzzle): Puzzle {
  const seed = hashString(`shape:${day}`);
  const kind = 1 + (seed % 7);
  const { size } = source;
  const order = Array.from({ length: size }, (_, i) => i);
  let s = hashString(`colors:${day}`);
  for (let i = order.length - 1; i > 0; i -= 1) {
    s = Math.imul(s ^ (s >>> 13), 0x5bd1e995) >>> 0;
    const j = s % (i + 1);
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  const regions = Array<number>(size * size);
  for (let index = 0; index < size * size; index += 1) {
    const [r, c] = orient(kind, Math.floor(index / size), index % size, size);
    regions[r * size + c] = order[source.regions[index]!]!;
  }
  const move = (index: number) => {
    const [r, c] = orient(kind, Math.floor(index / size), index % size, size);
    return r * size + c;
  };
  const solution = Array<number>(size);
  source.solution.forEach((col, row) => {
    const cell = move(row * size + col);
    solution[Math.floor(cell / size)] = cell % size;
  });
  return {
    id: dailyId(day),
    difficulty: source.difficulty,
    level: 0,
    size,
    regions,
    givens: source.givens.map(move).sort((a, b) => a - b),
    solution,
  };
}

export type DailyDay = { source: string; clearedAt?: string; ms?: number };

/** Days in a row with a clear, ending today, or yesterday while today is still open. */
export function streak(days: Readonly<Record<string, DailyDay>>, today: string): number {
  let day = days[today]?.clearedAt ? today : previousDay(today);
  let count = 0;
  while (days[day]?.clearedAt) {
    count += 1;
    day = previousDay(day);
  }
  return count;
}

/** Points for today's clear: a base, and a little more for each day of the streak, up to a week. */
export function dailyPoints(streakWithToday: number): number {
  return 15 + 3 * Math.min(Math.max(streakWithToday - 1, 0), 6);
}
