import { orientPuzzle } from "./canonical.ts";
import { dayKey, hashString } from "./daily.ts";
import type { Puzzle } from "./types.ts";

/**
 * 「ランダム」: up to RANDOM_PER_DAY fresh boards a day, drawn at random from a pool of boards
 * built and scored offline (scripts/gen/build-random-pool.ts) and shipped with the app version.
 * Each draw is turned or mirrored and recoloured, so a board can come back looking new.
 *
 * Nothing is generated on the device: a board that meets the ladder's quality bar takes about
 * 20 s of search on a laptop, a minute or more on a phone.
 */

export const RANDOM_PREFIX = "random-";
export const RANDOM_PER_DAY = 10;

/** Draws the save remembers: enough to avoid repeats for a month of full days, small in the save. */
export const RANDOM_KEEP = 300;

/** One drawn board: the day it counted against, when it was drawn, and its first clear. */
export type RandomEntry = { day: string; at: string; clearedAt?: string; ms?: number };

/**
 * The day a draw counts against: today, or the latest day already used when that is later. The day
 * never goes back, so setting the clock back a day does not give that day's 10 boards again.
 */
export function effectiveDay(entries: Readonly<Record<string, RandomEntry>>, now: Date | string): string {
  let day = typeof now === "string" ? now : dayKey(now);
  for (const entry of Object.values(entries)) if (entry.day > day) day = entry.day;
  return day;
}

/** Boards still to draw on `day`. */
export function randomLeft(entries: Readonly<Record<string, RandomEntry>>, day: string): number {
  let used = 0;
  for (const entry of Object.values(entries)) if (entry.day === day) used += 1;
  return Math.max(0, RANDOM_PER_DAY - used);
}

/** Boards the ランダム list shows, newest first: today's, and unfinished ones from earlier days. */
export function listedBoards(entries: Readonly<Record<string, RandomEntry>>, day: string): [string, RandomEntry][] {
  return Object.entries(entries)
    .filter(([, entry]) => entry.day === day || !entry.clearedAt)
    .sort((a, b) => (a[1].at < b[1].at ? 1 : a[1].at > b[1].at ? -1 : 0))
    .slice(0, RANDOM_PER_DAY * 2);
}

/** Points for a first clear: less than a ladder level (those pay once ever, these come 10 a day). */
export const RANDOM_POINTS: Record<RandomTier, number> = { attack: 6, pair: 10, group: 14 };

export function randomPoints(tier: RandomTier): number {
  return RANDOM_POINTS[tier];
}

/** Pool tiers, named after the chapter whose early levels they are built like. */
export const RANDOM_TIERS = ["attack", "pair", "group"] as const;
export type RandomTier = (typeof RANDOM_TIERS)[number];

/** A pool board before it is turned and recoloured. */
export type PoolBoard = Pick<Puzzle, "size" | "regions" | "givens" | "solution">;

/** `size.regions.givens.solution`, one base-36 digit per region and column, two per given cell. */
export function encodePoolBoard(board: PoolBoard): string {
  const digits = (values: readonly number[], width: number) => values.map((value) => value.toString(36).padStart(width, "0")).join("");
  return [board.size, digits(board.regions, 1), digits(board.givens, 2), digits(board.solution, 1)].join(".");
}

export function decodePoolBoard(code: string): PoolBoard {
  const [size, regions, givens, solution] = code.split(".") as [string, string, string, string];
  const singles = (text: string) => [...text].map((char) => parseInt(char, 36));
  const pairs = (text: string) => Array.from({ length: text.length / 2 }, (_, i) => parseInt(text.slice(i * 2, i * 2 + 2), 36));
  return { size: Number(size), regions: singles(regions), givens: pairs(givens), solution: singles(solution) };
}

/** What a draw is: which pool board, which turn, which colour order. Everything else follows. */
export type RandomDraw = { tier: RandomTier; board: number; turn: number; colors: number };

export function randomId(draw: RandomDraw): string {
  return `${RANDOM_PREFIX}${draw.tier}-${draw.board}-${draw.turn}-${draw.colors}`;
}

export function isRandomId(id: string): boolean {
  return id.startsWith(RANDOM_PREFIX);
}

export function parseRandomId(id: string): RandomDraw | null {
  const match = /^random-([a-z]+)-(\d+)-([0-7])-(\d+)$/.exec(id);
  if (!match || !RANDOM_TIERS.includes(match[1] as RandomTier)) return null;
  return { tier: match[1] as RandomTier, board: Number(match[2]), turn: Number(match[3]), colors: Number(match[4]) };
}

/** The playable puzzle of a draw, or null when the pool has no such board. */
export function randomPuzzle(draw: RandomDraw, pool: Readonly<Record<RandomTier, readonly string[]>>): Puzzle | null {
  const code = pool[draw.tier]?.[draw.board];
  if (!code) return null;
  const board = decodePoolBoard(code);
  const order = colorOrder(board.size, draw.colors);
  const base: Puzzle = {
    id: randomId(draw),
    difficulty: draw.tier === "group" ? "ultra" : draw.tier === "pair" ? "hard" : "normal",
    level: 0,
    size: board.size,
    regions: board.regions.map((region) => order[region]!),
    givens: board.givens,
    solution: board.solution,
  };
  return { ...orientPuzzle(base, draw.turn), id: base.id };
}

/** A shuffle of the colours, from a seed. */
function colorOrder(size: number, seed: number): number[] {
  const order = Array.from({ length: size }, (_, i) => i);
  let s = hashString(`colors:${seed}`);
  for (let i = order.length - 1; i > 0; i -= 1) {
    s = Math.imul(s ^ (s >>> 13), 0x5bd1e995) >>> 0;
    const j = s % (i + 1);
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order;
}

/**
 * A new draw for a tier: a board the player has not been given yet while any remain (then the
 * least recently given), a random turn and a random colour order.
 */
export function drawRandom(tier: RandomTier, poolSize: number, given: readonly string[], random: () => number = Math.random): RandomDraw | null {
  if (poolSize <= 0) return null;
  const used = new Map<number, number>();
  given.forEach((id, order) => {
    const draw = parseRandomId(id);
    if (draw && draw.tier === tier && draw.board < poolSize) used.set(draw.board, order);
  });
  const fresh = Array.from({ length: poolSize }, (_, i) => i).filter((i) => !used.has(i));
  let board: number;
  if (fresh.length > 0) {
    board = fresh[Math.floor(random() * fresh.length)]!;
  } else {
    // All given once: the board given longest ago comes back.
    board = [...used.entries()].sort((a, b) => a[1] - b[1])[0]![0];
  }
  return { tier, board, turn: Math.floor(random() * 8), colors: Math.floor(random() * 1_000_000) };
}

export type RandomPool = Record<RandomTier, string[]>;

let poolPromise: Promise<RandomPool> | null = null;

/** The pool is its own chunk: the home screen does not pay for it. */
export function loadRandomPool(): Promise<RandomPool> {
  poolPromise ??= import("../data/random-pool.json").then(
    (module) => module.default as RandomPool,
    (error: unknown) => {
      poolPromise = null;
      throw error;
    },
  );
  return poolPromise;
}
