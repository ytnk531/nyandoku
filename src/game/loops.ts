import { EXTRA2_FROM, EXTRA3_FROM, EXTRA_FROM } from "./chapters.ts";
import type { ExtraEntry } from "./extra-index.ts";

/**
 * The 番外 chapter (レベル146〜2000) goes round in 巡 (rounds) of 20 levels, all in the same rhythm
 * (the player chose this for レベル1001〜 on 2026-12-19, then asked for the start of 番外 too: by
 * then a player has been round the game once, so a loop suits them better than one more climb).
 * A round opens with quick 8×8 warm-ups, works through the earlier 番外 boards, meets an 11×11
 * board and 大きな組 boards, rests, and ends with an 11×11 大物.
 *
 * Nothing here is stored per level: the order follows from the 番外 list (extra-index.json), so
 * the entry chunk only grows by the new boards' list entries. Ids never move between boards (a
 * 番外 board is never rebuilt in place), so the order is the same on every device and version
 * that has the same list. tests/ladder.test.ts pins it.
 */

/** Kinds of new board (scripts/gen/build-loops.ts), each section's in id order from its newFrom. */
export const LOOP_KINDS = ["warmup", "pair11", "group10", "group11", "boss"] as const;
export type LoopKind = (typeof LOOP_KINDS)[number];

/** "old" is a 番外 board made before the rounds (the start-of-中級 boards, normal-201…2055). */
export type Slot = LoopKind | "old";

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
export const ROUND_LENGTH = ROUND_SLOTS.length;

/** 番外 starts at レベル146 and runs 855 levels to 1000: its first round is a short one, without slots 3–7. */
export const SHORT_ROUND_SLOTS: readonly Slot[] = ROUND_SLOTS.filter((_, index) => index < 2 || index > 6);

export type Section = {
  firstStep: number;
  rounds: readonly (readonly Slot[])[];
  /** The earlier 番外 boards the section draws its "old" slots from: levels [from, to). */
  old: readonly [number, number];
  /** Its new boards: one run of ids per kind, in LOOP_KINDS order, from here. */
  newFrom: number;
};

/** The first level of 番外: after the 145 levels of the technique chapters (ladder.json). */
export const EXTRA_FIRST_STEP = 146;
export const LATE_FIRST_STEP = 1001;

export const SECTIONS: readonly Section[] = [
  // レベル146〜1000 (2026-12-20): the boards that were レベル146〜1000 before the rounds, and normal-2556….
  { firstStep: EXTRA_FIRST_STEP, rounds: [SHORT_ROUND_SLOTS, ...Array.from({ length: 42 }, () => ROUND_SLOTS)], old: [EXTRA_FROM, EXTRA2_FROM], newFrom: 2556 },
  // レベル1001〜2000 (2026-12-19): normal-1056…2055 and normal-2056…2555.
  { firstStep: LATE_FIRST_STEP, rounds: Array.from({ length: 50 }, () => ROUND_SLOTS), old: [EXTRA2_FROM, EXTRA3_FROM], newFrom: EXTRA3_FROM },
];

/** Levels in a section. */
export function sectionLength(section: Section): number {
  return section.rounds.reduce((sum, round) => sum + round.length, 0);
}

/** Boards of a slot kind a section uses. */
export function sectionCount(section: Section, slot: Slot): number {
  return section.rounds.reduce((sum, round) => sum + round.filter((one) => one === slot).length, 0);
}

/**
 * The earlier 番外 boards a section keeps: the most fun (ねこ心拍) of its range, then from lighter to
 * weightier so later rounds get the weightier ones. The rest stay in the catalog off the ladder:
 * their clears and points are kept, like OFF_LADDER in ladder-order.ts.
 */
function oldStream(entries: readonly ExtraEntry[], section: Section): ExtraEntry[] {
  const old = entries.filter((entry) => entry.level >= section.old[0] && entry.level < section.old[1]);
  const keep = [...old].sort((a, b) => b.fun - a.fun || a.level - b.level).slice(0, sectionCount(section, "old"));
  return keep.sort((a, b) => a.difficulty - b.difficulty || a.level - b.level);
}

/** Ids of a section's levels in order, or null while the list does not hold every new board yet. */
export function sectionIds(entries: readonly ExtraEntry[], section: Section): string[] | null {
  const byLevel = new Map(entries.map((entry) => [entry.level, entry]));
  const streams = new Map<Slot, ExtraEntry[]>([["old", oldStream(entries, section)]]);
  let next = section.newFrom;
  for (const kind of LOOP_KINDS) {
    const run: ExtraEntry[] = [];
    const count = sectionCount(section, kind);
    for (let index = 0; index < count; index += 1) {
      const entry = byLevel.get(next + index);
      if (!entry) return null;
      run.push(entry);
    }
    streams.set(kind, run);
    next += count;
  }
  const taken = new Map<Slot, number>();
  const ids: string[] = [];
  for (const round of section.rounds) {
    for (const slot of round) {
      const at = taken.get(slot) ?? 0;
      taken.set(slot, at + 1);
      const entry = streams.get(slot)?.[at];
      if (!entry) return null;
      ids.push(entry.id);
    }
  }
  return ids;
}

/**
 * The 番外 chapter's ids in ladder order from EXTRA_FIRST_STEP. A section whose new boards are not
 * all in the list yet keeps the boards of its range in level order (how 番外 was before the rounds).
 */
export function extraLadderIds(entries: readonly ExtraEntry[]): string[] {
  return SECTIONS.flatMap((section) => {
    const rounds = sectionIds(entries, section);
    if (rounds) return rounds;
    const plain = entries.filter((entry) => entry.level >= section.old[0] && entry.level < section.old[1]);
    return plain.slice(0, sectionLength(section)).map((entry) => entry.id);
  });
}

export type RoundPlace = { round: number; slot: Slot; position: number; length: number; boss: boolean };

/** Where a ladder step sits in the rounds (numbered on through 番外), or null outside them. */
export function roundOf(step: number): RoundPlace | null {
  let round = 0;
  for (const section of SECTIONS) {
    let start = section.firstStep;
    for (const slots of section.rounds) {
      round += 1;
      if (step >= start && step < start + slots.length) {
        const position = step - start + 1;
        return { round, slot: slots[position - 1]!, position, length: slots.length, boss: position === slots.length };
      }
      start += slots.length;
    }
  }
  return null;
}
