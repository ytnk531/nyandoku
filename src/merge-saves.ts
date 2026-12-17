import { accessoryById } from "./game/accessories.ts";
import { catById } from "./game/avatars.ts";
import type { DailyDay } from "./game/daily.ts";
import type { RandomEntry } from "./game/random-pool.ts";
import type { ClearEntry, EarnEntry, GameRecord, OutboxItem, RatingRecord, SaveFile } from "./storage.ts";

/**
 * Two saves of one player (two devices, or a file and this device) made into one. Nothing the
 * player earned is lost: clears, owned cats and accessories, ratings and daily clears are joined.
 * Choices (settings, the selected cat, boards in progress) come from the save played last.
 *
 * The result does not depend on which save is `a` and which is `b`, apart from `feedback.installId`
 * (that is the device's own id, taken from `a`, the save on this device), and merging the result
 * with either input again changes nothing. That is what lets two devices sync through one copy
 * in the cloud without a lock: whatever order the merges happen in, they end in the same save.
 *
 * Points are not added up: each puzzle, daily and chapter bonus pays once however many devices
 * cleared it. The balance is worked out again as what was earned minus what the owned things
 * cost. A save whose balance does not match its own log (older builds, migrations) first gets a
 * one-time `adjust-` entry for the difference, so its points are kept as they were.
 */
export function mergeSaves(a: SaveFile, b: SaveFile, now = new Date().toISOString()): SaveFile {
  const left = withBalancedLog(a, now);
  const right = withBalancedLog(b, now);
  const [older, newer] = byRecency(left, right);
  const merged: SaveFile = {
    ...older,
    ...newer,
    schemaVersion: newer.schemaVersion,
    createdAt: earliest(left.createdAt, right.createdAt) ?? newer.createdAt,
    updatedAt: latest(left.updatedAt, right.updatedAt) ?? newer.updatedAt,
    progress: {
      ...older.progress,
      ...newer.progress,
      cleared: joinRecords(left.progress.cleared, right.progress.cleared, mergeClear),
      unlockFloor: joinRecords(left.progress.unlockFloor, right.progress.unlockFloor, (x, y) => Math.max(x ?? 0, y ?? 0)),
      packConverted: left.progress.packConverted || right.progress.packConverted,
      packVersion: Math.max(left.progress.packVersion, right.progress.packVersion),
      ladderFloor: Math.max(left.progress.ladderFloor, right.progress.ladderFloor),
      lastPlayed: { ...older.progress.lastPlayed, ...newer.progress.lastPlayed },
    },
    wallet: { points: 0, earnedLog: joinLog(left.wallet.earnedLog, right.wallet.earnedLog) },
    avatars: {
      owned: union(left.avatars.owned, right.avatars.owned),
      selected: newer.avatars.selected,
    },
    accessories: {
      owned: union(left.accessories.owned, right.accessories.owned),
      equipped: { ...newer.accessories.equipped },
    },
    ratings: joinRecords(left.ratings, right.ratings, newerRating),
    feedback: {
      installId: a.feedback.installId,
      outbox: joinOutbox(left.feedback.outbox, right.feedback.outbox),
    },
    settings: { ...older.settings, ...newer.settings },
    lastPuzzleId: newer.lastPuzzleId ?? older.lastPuzzleId,
    games: joinRecords(older.games, newer.games, (x, y) => (y ?? x) as GameRecord),
    daily: joinRecords(left.daily, right.daily, mergeDay),
    // Draws from both devices are kept: a day drawn on two devices offline can show more than 10,
    // and no more are drawn that day. A board's points are paid once by the log (joinLog).
    random: joinRecords(left.random ?? {}, right.random ?? {}, mergeRandom),
  };
  merged.wallet.points = balance(merged);
  if (merged.wallet.points < 0) {
    // Both devices spent the same points (one puzzle pays once). Keep the things, start from 0.
    merged.wallet.earnedLog.push({ puzzleId: `adjust-merge-${now}`, points: -merged.wallet.points, at: now });
    merged.wallet.points = 0;
  }
  return merged;
}

/** Points the save's log and belongings say it should have. */
export function balance(save: SaveFile): number {
  const earned = save.wallet.earnedLog.reduce((sum, entry) => sum + entry.points, 0);
  return earned - spent(save);
}

function spent(save: SaveFile): number {
  const cats = save.avatars.owned.reduce((sum, id) => sum + Math.max(0, catById(id)?.price ?? 0), 0);
  const items = save.accessories.owned.reduce((sum, id) => sum + Math.max(0, accessoryById(id)?.price ?? 0), 0);
  return cats + items;
}

/** A copy whose log explains its balance, with one `adjust-` entry when it did not. */
function withBalancedLog(save: SaveFile, now: string): SaveFile {
  const gap = save.wallet.points - balance(save);
  if (gap === 0) return save;
  // Named by the device, so the same old save merged twice (the cloud copy, then this device) adjusts once.
  const entry: EarnEntry = { puzzleId: `adjust-${save.feedback.installId}`, points: gap, at: save.createdAt || now };
  return { ...save, wallet: { points: save.wallet.points, earnedLog: [...save.wallet.earnedLog, entry] } };
}

function byRecency(a: SaveFile, b: SaveFile): [older: SaveFile, newer: SaveFile] {
  // Ties fall back to createdAt and then the JSON, so the order of the arguments never decides.
  const key = (save: SaveFile) => [save.updatedAt, save.createdAt, JSON.stringify(save)] as const;
  const [ka, kb] = [key(a), key(b)];
  for (let index = 0; index < ka.length; index += 1) {
    if (ka[index]! < kb[index]!) return [a, b];
    if (ka[index]! > kb[index]!) return [b, a];
  }
  return [a, b];
}

function joinRecords<T>(a: Partial<Record<string, T>>, b: Partial<Record<string, T>>, pick: (x: T | undefined, y: T | undefined) => T): Record<string, T> {
  const out: Record<string, T> = {};
  for (const key of union(Object.keys(a), Object.keys(b))) {
    const x = a[key];
    const y = b[key];
    out[key] = x === undefined ? (y as T) : y === undefined ? x : pick(x, y);
  }
  return out;
}

function union(a: readonly string[], b: readonly string[]): string[] {
  return [...new Set([...a, ...b])].sort();
}

function earliest(a: string | undefined, b: string | undefined): string | undefined {
  if (!a) return b;
  if (!b) return a;
  return a < b ? a : b;
}

function latest(a: string | undefined, b: string | undefined): string | undefined {
  if (!a) return b;
  if (!b) return a;
  return a > b ? a : b;
}

function minDefined(a: number | undefined, b: number | undefined): number | undefined {
  if (a === undefined) return b;
  if (b === undefined) return a;
  return Math.min(a, b);
}

function mergeClear(x: ClearEntry | undefined, y: ClearEntry | undefined): ClearEntry {
  const first = (x?.firstClearedAt ?? "") <= (y?.firstClearedAt ?? "") ? x! : y!;
  const merged: ClearEntry = { ...first, firstClearedAt: earliest(x?.firstClearedAt, y?.firstClearedAt) ?? first.firstClearedAt };
  const bestMs = minDefined(x?.bestMs, y?.bestMs);
  if (bestMs !== undefined) merged.bestMs = bestMs;
  const hints = minDefined(x?.hintsUsed, y?.hintsUsed);
  if (hints !== undefined) merged.hintsUsed = hints;
  return merged;
}

/** One entry per id: a puzzle, a day or a chapter pays once. The earliest one stays. */
function joinLog(a: readonly EarnEntry[], b: readonly EarnEntry[]): EarnEntry[] {
  const byId = new Map<string, EarnEntry>();
  for (const entry of [...a, ...b]) {
    const kept = byId.get(entry.puzzleId);
    if (!kept || entry.at < kept.at || (entry.at === kept.at && entry.points > kept.points)) byId.set(entry.puzzleId, entry);
  }
  return [...byId.values()].sort((x, y) => (x.at === y.at ? x.puzzleId.localeCompare(y.puzzleId) : x.at < y.at ? -1 : 1));
}

function newerRating(x: RatingRecord | undefined, y: RatingRecord | undefined): RatingRecord {
  if (!x) return y!;
  if (!y) return x;
  if (x.at !== y.at) return x.at > y.at ? x : y;
  return JSON.stringify(x) >= JSON.stringify(y) ? x : y;
}

function joinOutbox(a: readonly OutboxItem[], b: readonly OutboxItem[]): OutboxItem[] {
  const byId = new Map<string, OutboxItem>();
  for (const item of [...a, ...b]) {
    const kept = byId.get(item.puzzleId);
    if (!kept || item.at > kept.at || (item.at === kept.at && JSON.stringify(item) > JSON.stringify(kept))) byId.set(item.puzzleId, item);
  }
  return [...byId.values()].sort((x, y) => x.puzzleId.localeCompare(y.puzzleId));
}

function mergeDay(x: DailyDay | undefined, y: DailyDay | undefined): DailyDay {
  if (!x) return y!;
  if (!y) return x;
  if (x.clearedAt && y.clearedAt) return x.clearedAt <= y.clearedAt ? x : y;
  if (x.clearedAt) return x;
  if (y.clearedAt) return y;
  return x.source <= y.source ? x : y;
}

function mergeRandom(x: RandomEntry | undefined, y: RandomEntry | undefined): RandomEntry {
  if (!x) return y!;
  if (!y) return x;
  const first = x.at <= y.at ? x : y;
  const cleared = !x.clearedAt ? y : !y.clearedAt ? x : x.clearedAt <= y.clearedAt ? x : y;
  return { day: first.day, at: first.at, ...(cleared.clearedAt ? { clearedAt: cleared.clearedAt } : {}), ...(cleared.ms !== undefined ? { ms: cleared.ms } : {}) };
}
