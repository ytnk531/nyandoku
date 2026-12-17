import { accessoryById } from "../game/accessories.ts";
import { CATS, catById, knownAvatar, type AvatarId } from "../game/avatars.ts";
import type { SaveFile } from "../storage.ts";

/**
 * What the ranking shows of a player (docs/ranking.md): their cat, a number made from their id,
 * the points they have collected in all (spending on cats and accessories does not lower it) and
 * how many levels they have cleared. Nobody types a name, so nothing on the board can be rude.
 *
 * The limits below are also written in firestore.rules: the rules cannot run this file, so
 * tests/ranking-score.test.ts reads the rules and checks that both say the same.
 */

/**
 * Points a fresh entry may start with, and the ceiling on the first day (2026-12-01). It must equal
 * the rules published in the Firebase console, which only the owner can change by hand and which
 * stay at 12,000. Since 番外 (2026-12-17) the whole ladder pays about 54,000, so a player far into
 * 番外 shows on the ranking at this ceiling (allowedPoints holds every write under it, so their
 * entry keeps updating instead of being refused). Raise it here and in firestore.rules together,
 * and only once the console has the new rules.
 */
export const POINTS_BASE = 12_000;
/** The ceiling then rises by the most a day of 今日の1問 can pay, with room to spare. */
export const POINTS_PER_DAY = 40;
export const CAP_FROM = Date.UTC(2026, 11, 1);
/** One write may add this much, plus RISE_PER_SECOND for every second since the entry's last write. */
export const RISE_BURST = 300;
export const RISE_PER_SECOND = 2;
export const MAX_CLEARS = 1000;
/** Writes closer together than this are refused, so a stuck loop cannot burn the free quota. */
export const MIN_WRITE_GAP_S = 5;
/** The rules judge by the server's clock; a device's may run fast. Stay this far inside the limits. */
const CLOCK_SLACK_MS = 10 * 60_000;
export const TAG_MAX = 999;

export type RankingEntry = { cat: AvatarId; tag: number; points: number; clears: number };
export type RankingRow = RankingEntry & { id: string };

/** Everything the save has collected: the balance plus what was spent on cats and accessories. */
export function collectedPoints(save: SaveFile): number {
  const cats = save.avatars.owned.reduce((sum, id) => sum + Math.max(0, catById(id)?.price ?? 0), 0);
  const items = save.accessories.owned.reduce((sum, id) => sum + Math.max(0, accessoryById(id)?.price ?? 0), 0);
  return Math.max(0, Math.floor(save.wallet.points + cats + items));
}

export function clearCount(save: SaveFile): number {
  return Math.min(MAX_CLEARS, Object.keys(save.progress.cleared).length);
}

/** 1–999 from the player's id: the same on every device that signs in as them. */
export function tagFor(id: string): number {
  let hash = 2166136261;
  for (let index = 0; index < id.length; index += 1) {
    hash ^= id.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % TAG_MAX) + 1;
}

export function displayName(entry: { cat: string; tag: number }): string {
  return `${catById(entry.cat)?.name ?? CATS[0].name}${entry.tag}`;
}

/** The most points the rules let an entry hold at `now`. */
export function pointsCap(now: number): number {
  const days = Math.max(0, Math.floor((now - CAP_FROM) / 86_400_000));
  return POINTS_BASE + days * POINTS_PER_DAY;
}

/**
 * The points this write may send: the save's own, held under the ceiling and under how far the
 * rules let an entry rise since its last write (`previous`). A player who catches up after a long
 * time offline reaches their real score over a few writes instead of being turned away.
 */
export function allowedPoints(points: number, now: number, previous: { points: number; at: number } | null): number {
  const safeNow = now - CLOCK_SLACK_MS;
  let allowed = Math.min(points, pointsCap(safeNow));
  if (previous && allowed > previous.points) {
    const seconds = Math.max(0, Math.floor((safeNow - previous.at) / 1000));
    allowed = Math.min(allowed, previous.points + RISE_BURST + seconds * RISE_PER_SECOND);
  }
  return Math.max(0, allowed);
}

export function entryFor(save: SaveFile, id: string): RankingEntry {
  return { cat: knownAvatar(save.avatars.selected), tag: tagFor(id), points: collectedPoints(save), clears: clearCount(save) };
}
