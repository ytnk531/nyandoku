import { EXTRA2_FROM, EXTRA3_FROM } from "./chapters.ts";
import type { ExtraEntry } from "./extra-index.ts";

/**
 * レベル1001〜2000 as 50 rounds (巡) of 20 levels, all in the same rhythm (the player chose this,
 * 2026-12-19: by level 1000 a player has been round the game once, so a loop suits them better
 * than one more climb). A round opens with quick 8×8 warm-ups, works through the 番外 boards,
 * meets an 11×11 board and 大きな組 boards, rests, and ends with an 11×11 大物.
 *
 * Nothing here is stored per level: the order follows from the 番外 list (extra-index.json),
 * so the entry chunk only grows by the new boards' list entries. Ids never move between boards
 * (a 番外 board is never rebuilt in place), so the order below is the same on every device and
 * version that has the same list.
 */
export const LOOP_FIRST_STEP = 1001;
export const ROUND_LENGTH = 20;
export const ROUNDS = 50;

/** Kinds of new board (scripts/gen/build-loops.ts), in id order from LOOP_NEW_FROM. */
export const LOOP_KINDS = ["warmup", "pair11", "group10", "group11", "boss"] as const;
export type LoopKind = (typeof LOOP_KINDS)[number];

/** The first new board: the 番外 list ran to normal-2055 before the rounds (2026-12-17). */
export const LOOP_NEW_FROM = EXTRA3_FROM;

/** "old" is a 番外 board from normal-1056…2055 (the start-of-中級 boards). */
type Slot = LoopKind | "old";

/** One round, slot by slot: 1–2 warm-up, 3–7 番外, 8 rest, 9–12 番外, 13 11×11, 14 rest, 15–16 大きな組, 17 rest, 18 番外, 19 11×11 大きな組, 20 大物. */
export const ROUND_SLOTS: readonly Slot[] = [
  "warmup", "warmup",
  "old", "old", "old", "old", "old",
  "warmup",
  "old", "old", "old", "old",
  "pair11",
  "warmup",
  "group10", "group10",
  "warmup",
  "old",
  "group11",
  "boss",
];

const PER_ROUND = (slot: Slot) => ROUND_SLOTS.filter((one) => one === slot).length;

/** New boards of each kind: one run of ids per kind, in LOOP_KINDS order. */
export const LOOP_COUNTS: Record<LoopKind, number> = Object.fromEntries(LOOP_KINDS.map((kind) => [kind, PER_ROUND(kind) * ROUNDS])) as Record<LoopKind, number>;

export const LOOP_NEW_COUNT = LOOP_KINDS.reduce((sum, kind) => sum + LOOP_COUNTS[kind], 0);

/**
 * The 番外 boards that stay on the ladder: the most fun (ねこ心拍) of normal-1056…2055, then from
 * lighter to weightier so later rounds get the weightier ones. The rest stay in the catalog off
 * the ladder: their clears and points are kept, like OFF_LADDER in ladder-order.ts.
 */
function oldStream(entries: readonly ExtraEntry[]): ExtraEntry[] {
  const old = entries.filter((entry) => entry.level >= EXTRA2_FROM && entry.level < LOOP_NEW_FROM);
  const keep = [...old].sort((a, b) => b.fun - a.fun || a.level - b.level).slice(0, PER_ROUND("old") * ROUNDS);
  return keep.sort((a, b) => a.difficulty - b.difficulty || a.level - b.level);
}

/**
 * Ids of レベル1001〜2000 in order, or null while the list does not hold every new board yet
 * (then the 番外 chapter keeps its plain level order).
 */
export function loopIds(entries: readonly ExtraEntry[]): string[] | null {
  const byLevel = new Map(entries.map((entry) => [entry.level, entry]));
  const streams = new Map<Slot, ExtraEntry[]>([["old", oldStream(entries)]]);
  let next = LOOP_NEW_FROM;
  for (const kind of LOOP_KINDS) {
    const run: ExtraEntry[] = [];
    for (let index = 0; index < LOOP_COUNTS[kind]; index += 1) {
      const entry = byLevel.get(next + index);
      if (!entry) return null;
      run.push(entry);
    }
    streams.set(kind, run);
    next += LOOP_COUNTS[kind];
  }
  const taken = new Map<Slot, number>();
  const ids: string[] = [];
  for (let round = 0; round < ROUNDS; round += 1) {
    for (const slot of ROUND_SLOTS) {
      const at = taken.get(slot) ?? 0;
      taken.set(slot, at + 1);
      const entry = streams.get(slot)?.[at];
      if (!entry) return null;
      ids.push(entry.id);
    }
  }
  return ids;
}

/** Where a ladder step sits in the rounds, or null before レベル1001. */
export function roundOf(step: number): { round: number; slot: number; boss: boolean } | null {
  if (step < LOOP_FIRST_STEP || step >= LOOP_FIRST_STEP + ROUNDS * ROUND_LENGTH) return null;
  const offset = step - LOOP_FIRST_STEP;
  const slot = (offset % ROUND_LENGTH) + 1;
  return { round: Math.floor(offset / ROUND_LENGTH) + 1, slot, boss: slot === ROUND_LENGTH };
}
