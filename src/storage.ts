import { EXTRA_FROM, type Chapter } from "./game/chapters.ts";
import aliasesData from "./data/puzzle-aliases.json";
import { accessoryById, isExclusive, type Equipped } from "./game/accessories.ts";
import { catById } from "./game/avatars.ts";
import { CATALOG, LEGACY_MAP, openLevelCount, type PuzzleMeta } from "./game/catalog.ts";
import { dailyId, dailyPoints, isDailyId, streak, type DailyDay } from "./game/daily.ts";
import { awardFor, CHAPTER_CLEAR_BONUS, chapterBonusId, treatBonus, UNKNOWN_MISTAKES } from "./game/points.ts";
import { drawRandom, effectiveDay, isRandomId, listedBoards, parseRandomId, RANDOM_KEEP, randomId, randomLeft, randomPoints, type RandomEntry, type RandomTier } from "./game/random-pool.ts";
import { STARTING_LIVES } from "./game/tap.ts";
import type { CellUser, Difficulty, Puzzle } from "./game/types.ts";
import { LEGACY_SAVE_KEY, STORAGE_KEY } from "./env.ts";
import { hasStorage, readItem, writeItem } from "./local-store.ts";
import { shrinkPlayLog } from "./playlog.ts";
import { setSaveKept } from "./save-health.ts";
import { mirrorSave } from "./persist.ts";
import { mergeSaves } from "./merge-saves.ts";

export { STORAGE_KEY };

export const SCHEMA_VERSION = 4;

const ALIASES = aliasesData as Record<string, string>;
const KNOWN_TOP = new Set([
  "schemaVersion",
  "createdAt",
  "updatedAt",
  "progress",
  "wallet",
  "avatars",
  "accessories",
  "ratings",
  "feedback",
  "settings",
  "lastPuzzleId",
  "games",
  "daily",
  "random",
]);

export type Settings = {
  shade: boolean;
  conflicts: boolean;
  vibrate: boolean;
  sound: boolean;
  /** Put × on every empty cell a new cat rules out. */
  autoMark: boolean;
  /** Start each untouched board with × on every cell the fixed cats rule out. */
  autoMarkGivens: boolean;
  /** A letter per color in each cell's corner, for players who cannot tell some colors apart. */
  regionLetters: boolean;
};

export type Change = {
  index: number;
  prev: CellUser;
  next: CellUser;
};

export type GameRecord = {
  puzzleId: string;
  custom?: Puzzle;
  user: CellUser[];
  history: Change[][];
  elapsedMs: number;
  timerActive: boolean;
  hintsUsed: number;
  mistakes?: number;
  /** Hearts left on this board. Missing saves start from 3, minus any stored mistakes. */
  lives?: number;
  /** Stable ID of the puzzle this board was played on. Older boards have none. */
  hash?: string;
  /** Cats the player places to finish (size minus fixed cats), so home can show how far the board got. Older boards have none. */
  catsTotal?: number;
  /**
   * For the opt-in "stall" count (src/stats.ts), kept so a board finished on a later visit still
   * reports its longest hunt: game time of the last new right cat, and the longest stretch so far
   * that ended in one. Older boards have none.
   */
  stall?: { since: number; longest: number };
};

/** The stored stall progress of a board, when it fits the board's clock; null otherwise. */
export function stallOf(record: Pick<GameRecord, "elapsedMs" | "stall">): { since: number; longest: number } | null {
  const stall = record.stall;
  if (!stall || typeof stall !== "object") return null;
  const { since, longest } = stall;
  if (!Number.isFinite(since) || !Number.isFinite(longest) || since < 0 || longest < 0 || since > record.elapsedMs || longest > record.elapsedMs) return null;
  return { since, longest };
}

/** Whole days since the last clear (ladder or today's puzzle); 0 for a save with no clears. */
export function daysAway(save: SaveFile, now: Date): number {
  const times = [...Object.values(save.progress.cleared).map((entry) => entry.firstClearedAt), ...Object.values(save.daily).map((day) => day.clearedAt)]
    .map((at) => (at ? Date.parse(at) : Number.NaN))
    .filter((at) => Number.isFinite(at));
  if (times.length === 0) return 0;
  return Math.max(0, Math.floor((now.getTime() - Math.max(...times)) / 86400000));
}

/** Days away after which home welcomes the player back. */
export const AWAY_DAYS = 3;

/** How far an unfinished board got, for home's continue button: cats placed of cats to place. Null when unknown or untouched. */
export function boardProgress(save: SaveFile, meta: { id: string; hash: string }): { placed: number; total: number } | null {
  const game = save.games[meta.id];
  if (!game || !game.catsTotal || (game.hash && game.hash !== meta.hash)) return null;
  const placed = game.user.filter((cell) => cell === "cat").length;
  return placed > 0 && placed < game.catsTotal ? { placed, total: game.catsTotal } : null;
}

export type ClearEntry = {
  firstClearedAt: string;
  bestMs?: number;
  hintsUsed?: number;
};

export type EarnEntry = {
  puzzleId: string;
  points: number;
  at: string;
};

export type RatingValue = "good" | "ok" | "bad";

export type RatingRecord = {
  rating: RatingValue;
  reasons: string[];
  text: string;
  at: string;
  sentAt?: string;
};

export type OutboxItem = {
  puzzleId: string;
  rating: RatingValue;
  reasons: string[];
  text: string;
  at: string;
  solveMs: number | null;
  mistakes: number | null;
};

export type SaveFile = {
  schemaVersion: 4;
  createdAt: string;
  updatedAt: string;
  progress: {
    cleared: Record<string, ClearEntry>;
    /** Levels that stay open so a player who already had them does not lose them. */
    unlockFloor: Partial<Record<Difficulty, number>>;
    /** The 1000-pack clear counts were applied once. */
    packConverted: boolean;
    /**
     * 2: the thoughtful pack received the carried clear counts. 3: so did the human-technique pack.
     * 4: the three packs became one ladder and ladderFloor was set.
     */
    packVersion: number;
    /** Ladder steps 1..ladderFloor stay open: what the save had open in the three packs before the ladder. */
    ladderFloor: number;
    /** Last board opened in each difficulty, used when that pack is fully cleared. */
    lastPlayed: Partial<Record<Difficulty, string>>;
  };
  wallet: { points: number; earnedLog: EarnEntry[] };
  avatars: { owned: string[]; selected: string };
  accessories: { owned: string[]; equipped: Equipped };
  ratings: Record<string, RatingRecord>;
  feedback: { installId: string; outbox: OutboxItem[] };
  settings: Settings;
  lastPuzzleId: string | null;
  games: Record<string, GameRecord>;
  /** 今日の1問, by local day (YYYY-MM-DD): which ladder level it was made from, and the clear. */
  daily: Record<string, DailyDay>;
  /** ランダム: boards drawn from the pool (src/game/random-pool.ts), by puzzle id. */
  random: Record<string, RandomEntry>;
};

export type LoadPlan = {
  save: SaveFile;
  readOnly: boolean;
  writes: { key: string; value: string }[];
  /** The stored save did not parse: it was parked and a fresh one written in its place. */
  corrupt?: true;
};

type Store = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

let readOnlySave = false;

export const DEFAULT_SETTINGS: Settings = {
  shade: true,
  conflicts: true,
  vibrate: true,
  sound: true,
  autoMark: true,
  autoMarkGivens: true,
  regionLetters: false,
};

export function emptySave(now = new Date().toISOString()): SaveFile {
  return {
    schemaVersion: SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    progress: { cleared: {}, unlockFloor: {}, packConverted: false, packVersion: LADDER_PACK, ladderFloor: 0, lastPlayed: {} },
    wallet: { points: 0, earnedLog: [] },
    avatars: { owned: ["hachiware"], selected: "hachiware" },
    accessories: { owned: [], equipped: {} },
    ratings: {},
    feedback: { installId: newId(), outbox: [] },
    settings: { ...DEFAULT_SETTINGS },
    lastPuzzleId: null,
    games: {},
    daily: {},
    random: {},
  };
}

export function stablePuzzleId(puzzleId: string, metas: readonly PuzzleMeta[] = CATALOG): string {
  return metas.find((meta) => meta.id === puzzleId)?.hash ?? puzzleId;
}

export function isCleared(save: SaveFile, puzzleId: string, metas: readonly PuzzleMeta[] = CATALOG, aliases: Record<string, string> = ALIASES): boolean {
  const stable = stablePuzzleId(puzzleId, metas);
  if (save.progress?.cleared?.[stable] || save.progress?.cleared?.[puzzleId]) return true;
  for (const oldId of formerIds(aliases).get(stable) ?? []) {
    if (save.progress?.cleared?.[oldId]) return true;
  }
  return false;
}

/**
 * The aliases turned around (new board → the boards it replaced), built once per table. Walking
 * the whole table for every level made each list of clears cost a quarter second on a slow phone.
 */
const FORMER_IDS = new WeakMap<Record<string, string>, Map<string, string[]>>();
function formerIds(aliases: Record<string, string>): Map<string, string[]> {
  let former = FORMER_IDS.get(aliases);
  if (!former) {
    former = new Map();
    for (const [oldId, nextId] of Object.entries(aliases)) {
      const list = former.get(nextId);
      if (list) list.push(oldId);
      else former.set(nextId, [oldId]);
    }
    FORMER_IDS.set(aliases, former);
  }
  return former;
}

export function clearedPuzzleIds(save: SaveFile, metas: readonly PuzzleMeta[] = CATALOG, aliases: Record<string, string> = ALIASES): Set<string> {
  const ids = new Set<string>();
  for (const meta of metas) {
    if (isCleared(save, meta.id, metas, aliases)) ids.add(meta.id);
  }
  return ids;
}

export function ratingFor(save: SaveFile, puzzleId: string, metas: readonly PuzzleMeta[] = CATALOG): RatingRecord | null {
  const stable = stablePuzzleId(puzzleId, metas);
  return save.ratings?.[stable] ?? save.ratings?.[puzzleId] ?? null;
}

/** Fixes today's source the first time it is opened, and drops boards of earlier days. */
export function openDaily(save: SaveFile, day: string, source: string): DailyDay {
  const today = dailyId(day);
  for (const id of Object.keys(save.games)) if (isDailyId(id) && id !== today) delete save.games[id];
  save.daily[day] ??= { source };
  return save.daily[day];
}

/** Today's first clear: points by streak, plus the treats left. Returns the points given (0 for a replay). */
export function recordDailyClear(save: SaveFile, day: string, elapsedMs: number, mistakes: number, now = new Date().toISOString()): number {
  const entry = save.daily[day];
  if (!entry || entry.clearedAt) return 0;
  entry.clearedAt = now;
  entry.ms = elapsedMs;
  const points = dailyPoints(streak(save.daily, day)) + treatBonus(mistakes);
  save.wallet.points += points;
  save.wallet.earnedLog.push({ puzzleId: dailyId(day), points, at: now });
  save.updatedAt = now;
  return points;
}

/**
 * A new ランダム board for today, or null when today's RANDOM_PER_DAY are used up (or the pool is
 * empty). The day never runs backwards (effectiveDay), so turning the clock back does not hand out
 * another day's boards. Old entries beyond RANDOM_KEEP are dropped, with their boards.
 */
export function drawRandomBoard(save: SaveFile, tier: RandomTier, poolSize: number, now = new Date(), random: () => number = Math.random): string | null {
  const day = effectiveDay(save.random, now);
  if (randomLeft(save.random, day) <= 0) return null;
  const order = Object.entries(save.random).sort((a, b) => (a[1].at < b[1].at ? -1 : a[1].at > b[1].at ? 1 : 0));
  const draw = drawRandom(tier, poolSize, order.map(([id]) => id), random);
  if (!draw) return null;
  let id = randomId(draw);
  // The same board, turn and colours twice is all but impossible; never let it reuse an entry.
  for (let bump = 1; save.random[id]; bump += 1) id = randomId({ ...draw, colors: draw.colors + bump });
  save.random[id] = { day, at: now.toISOString() };
  for (const [old] of order.slice(0, Math.max(0, order.length + 1 - RANDOM_KEEP))) delete save.random[old];
  // Only boards the list still shows keep their board in the save: every move rewrites the whole
  // save, and a board is about 1 kB. The draw itself stays, so the board is not given again soon.
  const listed = new Set(listedBoards(save.random, day).map(([listedId]) => listedId));
  for (const gameId of Object.keys(save.games)) if (isRandomId(gameId) && parseRandomId(gameId) && !listed.has(gameId)) delete save.games[gameId];
  save.updatedAt = now.toISOString();
  return id;
}

/** First clear of a ランダム board: a few points by tier plus the treats left, once per board. Returns the points given. */
export function recordRandomClear(save: SaveFile, id: string, elapsedMs: number, mistakes: number, now = new Date().toISOString()): number {
  const entry = save.random[id];
  const draw = parseRandomId(id);
  if (!entry || !draw || entry.clearedAt) return 0;
  entry.clearedAt = now;
  entry.ms = elapsedMs;
  save.updatedAt = now;
  // The log pays an id once, also when two devices merge (merge-saves joinLog).
  if (save.wallet.earnedLog.some((item) => item.puzzleId === id)) return 0;
  const points = randomPoints(draw.tier) + treatBonus(mistakes);
  save.wallet.points += points;
  save.wallet.earnedLog.push({ puzzleId: id, points, at: now });
  return points;
}

/** True once the chapter's clear bonus is in the wallet. */
export function hasChapterBonus(save: SaveFile, chapter: Chapter): boolean {
  return save.wallet.earnedLog.some((entry) => entry.puzzleId === chapterBonusId(chapter));
}

/** The chapter's clear bonus, once ever. Call when every level of it is cleared. Returns the points given. */
export function recordChapterClear(save: SaveFile, chapter: Chapter, now = new Date().toISOString()): number {
  if (hasChapterBonus(save, chapter)) return 0;
  const points = CHAPTER_CLEAR_BONUS[chapter];
  save.wallet.points += points;
  save.wallet.earnedLog.push({ puzzleId: chapterBonusId(chapter), points, at: now });
  save.updatedAt = now;
  return points;
}

export function recordClear(
  save: SaveFile,
  puzzleId: string,
  elapsedMs: number,
  hintsUsed: number,
  mistakes: number,
  now = new Date().toISOString(),
  metas: readonly PuzzleMeta[] = CATALOG,
): number {
  const stable = stablePuzzleId(puzzleId, metas);
  const existing = matchingClear(save, puzzleId, metas);
  if (existing) {
    if (existing.bestMs === undefined || elapsedMs < existing.bestMs) existing.bestMs = elapsedMs;
    save.updatedAt = now;
    return 0;
  }
  const meta = metas.find((item) => item.id === puzzleId);
  const awarded = meta ? awardFor(meta, mistakes) : 10;
  save.progress.cleared[stable] = { firstClearedAt: now, bestMs: elapsedMs, hintsUsed };
  save.wallet.points += awarded;
  save.wallet.earnedLog.push({ puzzleId: stable, points: awarded, at: now });
  save.updatedAt = now;
  return awarded;
}

export function recordRating(
  save: SaveFile,
  puzzleId: string,
  patch: { rating: RatingValue; reasons: string[]; text: string; solveMs: number | null; mistakes: number | null },
  now = new Date().toISOString(),
  metas: readonly PuzzleMeta[] = CATALOG,
): void {
  const stable = stablePuzzleId(puzzleId, metas);
  const text = patch.text.slice(0, 200);
  const reasons = patch.reasons.filter((reason) => typeof reason === "string").slice(0, 8);
  const previous = save.ratings[stable];
  save.ratings[stable] = {
    ...(previous ?? {}),
    rating: patch.rating,
    reasons,
    text,
    at: now,
  };
  delete save.ratings[stable].sentAt;
  save.feedback.outbox = save.feedback.outbox.filter((item) => item.puzzleId !== stable);
  save.feedback.outbox.push({
    puzzleId: stable,
    rating: patch.rating,
    reasons,
    text,
    at: now,
    solveMs: patch.solveMs,
    mistakes: patch.mistakes,
  });
  save.updatedAt = now;
}

export function markRatingSent(save: SaveFile, puzzleId: string, sentAt: string): void {
  const rating = save.ratings[puzzleId];
  if (rating) rating.sentAt = sentAt;
  save.feedback.outbox = save.feedback.outbox.filter((item) => item.puzzleId !== puzzleId);
  save.updatedAt = sentAt;
}

export function buyAvatar(save: SaveFile, id: string): boolean {
  const cat = catById(id);
  if (!cat || cat.price <= 0 || save.avatars.owned.includes(id) || save.wallet.points < cat.price) return false;
  save.wallet.points -= cat.price;
  save.avatars.owned.push(id);
  save.updatedAt = new Date().toISOString();
  return true;
}

export function selectAvatar(save: SaveFile, id: string): boolean {
  if (!save.avatars.owned.includes(id)) return false;
  save.avatars.selected = id;
  save.updatedAt = new Date().toISOString();
  return true;
}

export function buyAccessory(save: SaveFile, id: string): boolean {
  const item = accessoryById(id);
  if (!item || isExclusive(id) || save.accessories.owned.includes(id) || save.wallet.points < item.price) return false;
  save.wallet.points -= item.price;
  save.accessories.owned.push(id);
  save.updatedAt = new Date().toISOString();
  return true;
}

/** Adds an item that is given, not bought (src/ranking/honors.ts). False when it is already there. */
export function grantAccessory(save: SaveFile, id: string): boolean {
  if (!accessoryById(id) || save.accessories.owned.includes(id)) return false;
  save.accessories.owned.push(id);
  save.updatedAt = new Date().toISOString();
  return true;
}

export function toggleAccessory(save: SaveFile, id: string): boolean {
  const item = accessoryById(id);
  if (!item || !save.accessories.owned.includes(id)) return false;
  if (save.accessories.equipped[item.slot] === id) delete save.accessories.equipped[item.slot];
  else save.accessories.equipped[item.slot] = id;
  save.updatedAt = new Date().toISOString();
  return true;
}

export function migrateSave(stored: unknown, legacyMap: Record<string, string> = LEGACY_MAP, metas: readonly PuzzleMeta[] = CATALOG, now = new Date().toISOString()): SaveFile {
  const raw = asRecord(stored) ?? {};
  const version = typeof raw.schemaVersion === "number" ? raw.schemaVersion : typeof raw.version === "number" ? raw.version : 0;
  if (version >= SCHEMA_VERSION) return normalizeCurrent(raw, now);
  if (version === 3) {
    const save = normalizeCurrent(raw, now, false);
    convertPack(save, now);
    placeOnLadder(save);
    return save;
  }
  const base = emptySave(now);
  base.settings = readSettings(raw.settings);
  const legacy = version === 1 ? remapLegacy(raw, legacyMap, metas) : { cleared: readLegacyClears(raw.cleared), games: readGames(raw.games), lastPuzzleId: readId(raw.lastPuzzleId) };
  const save = keepUnknown(finishLegacy(base, legacy.cleared, legacy.games, legacy.lastPuzzleId, now, metas), raw);
  convertPack(save, now);
  convertThoughtful(save, now);
  placeOnLadder(save);
  return save;
}

export function planLoad(
  input: { current: string | null; legacy: string | null },
  keys: { current: string; legacy: string } = { current: STORAGE_KEY, legacy: LEGACY_SAVE_KEY },
  now = new Date().toISOString(),
  metas: readonly PuzzleMeta[] = CATALOG,
): LoadPlan {
  try {
    return planLoadWithPacks(input, keys, now, metas);
  } catch (error) {
    if (!(error instanceof LegacyPacksMissing)) throw error;
    // main.tsx loads the old catalogs before the first render, so this is a
    // safety net: show an empty board, never overwrite the stored save, and
    // fetch the catalogs so the next load can migrate it.
    void import("./legacy-packs.ts");
    return { save: emptySave(now), readOnly: true, writes: [] };
  }
}

function planLoadWithPacks(
  input: { current: string | null; legacy: string | null },
  keys: { current: string; legacy: string },
  now: string,
  metas: readonly PuzzleMeta[],
): LoadPlan {
  if (input.current) {
    const parsed = parseJson(input.current);
    if (!parsed.ok) {
      const fresh = emptySave(now);
      return {
        save: fresh,
        readOnly: false,
        corrupt: true,
        writes: [
          { key: `${keys.current}-corrupt-${stamp(now)}`, value: input.current },
          { key: keys.current, value: JSON.stringify(fresh) },
        ],
      };
    }
    const version = typeof parsed.value.schemaVersion === "number" ? parsed.value.schemaVersion : 0;
    if (version > SCHEMA_VERSION) {
      return { save: hydrateNewer(parsed.value, now), readOnly: true, writes: [] };
    }
    const save = version >= SCHEMA_VERSION ? normalizeCurrent(parsed.value, now) : migrateSave(parsed.value, LEGACY_MAP, metas, now);
    const storedPack = typeof asRecord(parsed.value.progress)?.packVersion === "number" ? (asRecord(parsed.value.progress)?.packVersion as number) : 0;
    const packMoved = save.progress.packVersion > storedPack;
    const writes = version >= SCHEMA_VERSION && !missingPieces(parsed.value) && !packMoved ? [] : [{ key: keys.current, value: JSON.stringify(save) }];
    return { save, readOnly: false, writes };
  }
  if (input.legacy) {
    const parsed = parseJson(input.legacy);
    if (!parsed.ok) {
      const fresh = emptySave(now);
      return {
        save: fresh,
        readOnly: false,
        writes: [
          { key: `${keys.legacy}-corrupt-${stamp(now)}`, value: input.legacy },
          { key: keys.current, value: JSON.stringify(fresh) },
        ],
      };
    }
    const version = typeof parsed.value.schemaVersion === "number" ? parsed.value.schemaVersion : typeof parsed.value.version === "number" ? parsed.value.version : 0;
    if (version > SCHEMA_VERSION) return { save: hydrateNewer(parsed.value, now), readOnly: true, writes: [] };
    const save = migrateSave(parsed.value, LEGACY_MAP, metas, now);
    return { save, readOnly: false, writes: [{ key: keys.current, value: JSON.stringify(save) }] };
  }
  return { save: emptySave(now), readOnly: false, writes: [] };
}

export function planImport(raw: string, now = new Date().toISOString()): LoadPlan | { error: string } {
  const parsed = parseJson(raw);
  if (!parsed.ok) return { error: "読み込めませんでした。" };
  return planLoad({ current: raw, legacy: null }, { current: STORAGE_KEY, legacy: LEGACY_SAVE_KEY }, now);
}

/**
 * Set when the stored save did not parse and a fresh one replaced it. The IndexedDB mirror
 * then still holds the last good save, so it must not be overwritten with the fresh one until
 * App has had the chance to bring it back (restoreFromMirror).
 */
let mirrorHoldsRescue = false;

export function saveNeedsRescue(): boolean {
  return mirrorHoldsRescue;
}

export function rescueDone(): void {
  mirrorHoldsRescue = false;
}

function mirror(json: string): void {
  if (!mirrorHoldsRescue) mirrorSave(json);
}

export function loadSave(): SaveFile {
  const plan = planLoad({ current: readItem(STORAGE_KEY), legacy: readItem(LEGACY_SAVE_KEY) });
  readOnlySave = plan.readOnly;
  if (plan.corrupt) mirrorHoldsRescue = true;
  if (!plan.readOnly) {
    for (const write of plan.writes) safeSetItem(write.key, write.value);
    const current = readItem(STORAGE_KEY);
    if (current) mirror(current);
  }
  return plan.save;
}

/**
 * localStorage.setItem throws when the quota is full or storage is disabled
 * (some private modes). A failed write must not take the game screen down,
 * so it is reported as false and the IndexedDB mirror still gets a copy.
 */
export function safeSetItem(key: string, value: string): boolean {
  return writeItem(key, value);
}

const writeListeners = new Set<() => void>();

/** Called after every save the game writes (not after a sync stores one). Returns the unsubscribe. */
export function onSaveWritten(listener: () => void): () => void {
  writeListeners.add(listener);
  return () => writeListeners.delete(listener);
}

export function writeSave(save: SaveFile): void {
  if (readOnlySave) return;
  save.updatedAt = new Date().toISOString();
  storeSave(save);
  for (const listener of writeListeners) listener();
}

/**
 * Writes the save as it is, without stamping updatedAt: for a save that came out of a merge
 * with the cloud copy, whose updatedAt says when the player last played on any device.
 */
export function storeSave(save: SaveFile): void {
  if (readOnlySave) return;
  const json = JSON.stringify(save);
  let kept = safeSetItem(STORAGE_KEY, json);
  if (!kept && hasStorage()) {
    // Storage is full. The save matters more than the playtest log.
    shrinkPlayLog();
    kept = safeSetItem(STORAGE_KEY, json);
  }
  if (!kept && hasStorage() && readBackups().length > 1) {
    // Still full: the import undo steps go next, except the oldest (the save from before any import).
    writeBackups(readBackups().slice(0, 1));
    kept = safeSetItem(STORAGE_KEY, json);
  }
  setSaveKept(kept);
  mirror(json);
}

export function updateSave(mutate: (save: SaveFile) => void): SaveFile {
  const save = loadSave();
  mutate(save);
  writeSave(save);
  return save;
}

/**
 * The saves that imports replaced, newest last, so a wrong file can be taken back, one step at a
 * time. Older builds kept one raw save here; that reads as a list of one.
 */
export const BEFORE_IMPORT_KEY = `${STORAGE_KEY}-before-import`;
/** How many replaced saves are kept. The oldest one (the device's own, before any import) always stays. */
export const IMPORT_BACKUPS = 3;

function readBackups(): string[] {
  const raw = readItem(BEFORE_IMPORT_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    // Not JSON: still keep it, it may be the only copy of someone's progress.
  }
  return [raw];
}

function writeBackups(backups: readonly string[]): void {
  writeItem(BEFORE_IMPORT_KEY, JSON.stringify(backups));
}

/** The save an undo would bring back, if any. */
export function lastImportBackup(): string | null {
  return readBackups().at(-1) ?? null;
}

export function canUndoImport(): boolean {
  return readBackups().length > 0;
}

/**
 * Joins a save from elsewhere (a file, another device) into this device's: clears, points and
 * belongings from both are kept (src/merge-saves.ts). The save it replaces is kept for undo, as
 * with replaceSave.
 */
export function mergeIntoSave(raw: string): { save: SaveFile; error: string | null } {
  const plan = planImport(raw);
  if ("error" in plan) return { save: loadSave(), error: plan.error };
  if (plan.readOnly) return { save: loadSave(), error: "新しい版のアプリで作られたデータです。アプリを更新してから読み込んでください。" };
  const merged = mergeSaves(loadSave(), plan.save);
  return replaceSave(JSON.stringify(merged));
}

export function replaceSave(raw: string, { undo = false }: { undo?: boolean } = {}): { save: SaveFile; error: string | null } {
  const plan = planImport(raw);
  if ("error" in plan) return { save: loadSave(), error: plan.error };
  const current = readItem(STORAGE_KEY);
  if (!undo && current && current !== raw) {
    const backups = [...readBackups(), current];
    // Over the limit: drop the second oldest, never the first (the save from before any import).
    while (backups.length > IMPORT_BACKUPS) backups.splice(1, 1);
    writeBackups(backups);
  }
  readOnlySave = plan.readOnly;
  for (const write of plan.writes) writeItem(write.key, write.value);
  if (!plan.readOnly && plan.writes.length === 0) writeItem(STORAGE_KEY, JSON.stringify(plan.save));
  return { save: plan.save, error: null };
}

/** Put back the save from before the last import. Undo again to go one import further back. */
export function undoImport(): { save: SaveFile; error: string | null } {
  const backups = readBackups();
  const before = backups.pop();
  if (!before) return { save: loadSave(), error: "戻せるデータがありません。" };
  const result = replaceSave(before, { undo: true });
  if (!result.error) writeBackups(backups);
  return result;
}

export function saveIsReadOnly(): boolean {
  return readOnlySave;
}

export function freshUser(size: number): CellUser[] {
  return Array.from({ length: size * size }, () => "empty");
}

export function resetStoredGame(puzzle: Puzzle): void {
  updateSave((save) => {
    save.games[puzzle.id] = {
      puzzleId: puzzle.id,
      custom: puzzle.id.startsWith("random-") ? puzzle : undefined,
      user: freshUser(puzzle.size),
      history: [],
      elapsedMs: 0,
      timerActive: false,
      hintsUsed: 0,
      mistakes: 0,
      lives: STARTING_LIVES,
      hash: stablePuzzleId(puzzle.id),
    };
    save.lastPuzzleId = puzzle.id;
  });
}

/** Stable IDs of puzzles that replaced an older puzzle under the same level ID. */
const REPLACEMENTS = new Set(Object.values(ALIASES));

/**
 * Undo steps of puzzles already cleared are dropped from the save. Every move rewrites the
 * whole save (and its IndexedDB copy), and 200 undo steps on each of 150 boards would make it
 * megabytes: slow on every tap on a cheap phone, and close to the browser's storage limit.
 * The boards themselves and every clear stay; only undo on a reopened cleared board goes.
 */
export function pruneFinishedHistory(save: SaveFile, keepId: string): void {
  const cleared = clearedPuzzleIds(save);
  for (const [id, game] of Object.entries(save.games)) {
    if (id !== keepId && game.history.length > 0 && cleared.has(id)) game.history = [];
  }
}

export function recordFor(save: SaveFile, puzzle: Puzzle, metas: readonly PuzzleMeta[] = CATALOG): GameRecord {
  const existing = save.games[puzzle.id];
  const stable = stablePuzzleId(puzzle.id, metas);
  // A board saved on the puzzle this level had before is not this puzzle's board.
  const samePuzzle = existing?.hash ? existing.hash === stable : !REPLACEMENTS.has(stable);
  if (existing && samePuzzle && existing.user.length === puzzle.size * puzzle.size) return existing;
  return {
    puzzleId: puzzle.id,
    custom: puzzle.id.startsWith("random-") ? puzzle : undefined,
    user: freshUser(puzzle.size),
    history: [],
    elapsedMs: 0,
    timerActive: false,
    hintsUsed: 0,
    mistakes: 0,
  };
}

/** The fastest clear time this save has for the puzzle (its own id, its stable id or a former id), or null. */
export function bestTime(save: SaveFile, puzzleId: string, metas: readonly PuzzleMeta[] = CATALOG): number | null {
  const best = matchingClear(save, puzzleId, metas)?.bestMs;
  return typeof best === "number" && Number.isFinite(best) && best >= 0 ? best : null;
}

function matchingClear(save: SaveFile, puzzleId: string, metas: readonly PuzzleMeta[]): ClearEntry | undefined {
  const stable = stablePuzzleId(puzzleId, metas);
  if (save.progress.cleared[stable]) return save.progress.cleared[stable];
  if (save.progress.cleared[puzzleId]) return save.progress.cleared[puzzleId];
  for (const oldId of formerIds(ALIASES).get(stable) ?? []) {
    if (save.progress.cleared[oldId]) return save.progress.cleared[oldId];
  }
  return undefined;
}

function finishLegacy(base: SaveFile, cleared: Record<string, { elapsedMs?: number; hintsUsed?: number }>, games: Record<string, GameRecord>, lastPuzzleId: string | null, now: string, metas: readonly PuzzleMeta[]): SaveFile {
  const seen = new Set<string>();
  for (const [id, record] of Object.entries(cleared)) {
    const stable = stablePuzzleId(id, metas);
    if (seen.has(stable)) continue;
    seen.add(stable);
    const meta = metas.find((item) => item.id === id);
    const points = meta ? awardFor(meta, UNKNOWN_MISTAKES) : 10;
    base.progress.cleared[stable] = {
      firstClearedAt: now,
      ...(typeof record.elapsedMs === "number" ? { bestMs: record.elapsedMs } : {}),
      ...(typeof record.hintsUsed === "number" ? { hintsUsed: record.hintsUsed } : {}),
    };
    base.wallet.points += points;
    base.wallet.earnedLog.push({ puzzleId: stable, points, at: now });
  }
  base.games = games;
  base.lastPuzzleId = lastPuzzleId;
  return base;
}

function remapLegacy(raw: Record<string, unknown>, legacyMap: Record<string, string>, metas: readonly PuzzleMeta[]): { cleared: Record<string, { elapsedMs?: number; hintsUsed?: number }>; games: Record<string, GameRecord>; lastPuzzleId: string | null } {
  const hashToId = new Map(metas.map((meta) => [meta.hash, meta.id]));
  const remap = (id: string): string | null => {
    const hash = legacyMap[id];
    if (!hash) return null;
    return hashToId.get(hash) ?? null;
  };
  const cleared: Record<string, { elapsedMs?: number; hintsUsed?: number }> = {};
  for (const [id, record] of Object.entries(asRecord(raw.cleared) ?? {})) {
    const next = remap(id);
    const item = asRecord(record);
    if (!next || !item) continue;
    const elapsedMs = typeof item.elapsedMs === "number" ? item.elapsedMs : undefined;
    const previous = cleared[next];
    if (!previous || (elapsedMs !== undefined && (previous.elapsedMs === undefined || elapsedMs < previous.elapsedMs))) {
      cleared[next] = { elapsedMs, hintsUsed: typeof item.hintsUsed === "number" ? item.hintsUsed : undefined };
    }
  }
  const games: Record<string, GameRecord> = {};
  for (const [id, game] of Object.entries(readGames(raw.games))) {
    const next = remap(id);
    if (!next || games[next]) continue;
    games[next] = { ...game, puzzleId: next };
  }
  const lastRaw = readId(raw.lastPuzzleId);
  return { cleared, games, lastPuzzleId: lastRaw ? remap(lastRaw) : null };
}

function normalizeCurrent(raw: Record<string, unknown>, now: string, ladder = true): SaveFile {
  const save = emptySave(typeof raw.createdAt === "string" ? raw.createdAt : now);
  save.updatedAt = typeof raw.updatedAt === "string" ? raw.updatedAt : now;
  save.settings = readSettings(raw.settings);
  save.lastPuzzleId = readId(raw.lastPuzzleId);
  save.games = readGames(raw.games);
  save.daily = readDaily(raw.daily);
  save.random = readRandom(raw.random);
  const progress = asRecord(raw.progress);
  const cleared = asRecord(progress?.cleared) ?? asRecord(raw.cleared) ?? {};
  for (const [id, value] of Object.entries(cleared)) {
    const entry = readClear(value, now);
    if (entry) save.progress.cleared[id] = entry;
  }
  save.progress.unlockFloor = readFloor(progress?.unlockFloor);
  save.progress.packConverted = progress?.packConverted === true;
  save.progress.packVersion = typeof progress?.packVersion === "number" ? progress.packVersion : 0;
  save.progress.lastPlayed = readLastPlayed(progress?.lastPlayed);
  save.progress.ladderFloor = typeof progress?.ladderFloor === "number" && Number.isFinite(progress.ladderFloor) ? Math.max(0, progress.ladderFloor) : 0;
  convertThoughtful(save, now);
  if (ladder) placeOnLadder(save);
  keepUnknown(save.progress as unknown as Record<string, unknown>, progress ?? {}, ["cleared", "unlockFloor", "packConverted", "packVersion", "ladderFloor", "lastPlayed"]);
  const wallet = asRecord(raw.wallet);
  if (wallet) {
    save.wallet.points = typeof wallet.points === "number" && Number.isFinite(wallet.points) ? wallet.points : 0;
    save.wallet.earnedLog = Array.isArray(wallet.earnedLog) ? wallet.earnedLog.filter(isEarn).map((item) => item as EarnEntry) : [];
    keepUnknown(save.wallet as unknown as Record<string, unknown>, wallet, ["points", "earnedLog"]);
  }
  const avatars = asRecord(raw.avatars);
  if (avatars) {
    save.avatars.owned = stringList(avatars.owned);
    if (!save.avatars.owned.includes("hachiware")) save.avatars.owned.unshift("hachiware");
    save.avatars.selected = typeof avatars.selected === "string" ? avatars.selected : "hachiware";
    keepUnknown(save.avatars as unknown as Record<string, unknown>, avatars, ["owned", "selected"]);
  }
  const accessories = asRecord(raw.accessories);
  if (accessories) {
    save.accessories.owned = stringList(accessories.owned);
    save.accessories.equipped = readEquipped(accessories.equipped);
    keepUnknown(save.accessories as unknown as Record<string, unknown>, accessories, ["owned", "equipped"]);
  }
  const ratings = asRecord(raw.ratings);
  if (ratings) {
    for (const [id, value] of Object.entries(ratings)) {
      const rating = readRating(value, now);
      if (rating) save.ratings[id] = rating;
    }
  }
  const feedback = asRecord(raw.feedback);
  if (feedback) {
    save.feedback.installId = typeof feedback.installId === "string" && feedback.installId ? feedback.installId : save.feedback.installId;
    save.feedback.outbox = Array.isArray(feedback.outbox) ? feedback.outbox.filter(isOutbox).map((item) => item as OutboxItem) : [];
    keepUnknown(save.feedback as unknown as Record<string, unknown>, feedback, ["installId", "outbox"]);
  }
  return keepUnknown(save, raw);
}

function hydrateNewer(raw: Record<string, unknown>, now: string): SaveFile {
  const save = normalizeCurrent(raw, now);
  save.schemaVersion = raw.schemaVersion as 4;
  return keepUnknown(save, raw);
}

type PackMeta = { id: string; hash: string; difficulty: Difficulty };
export type LegacyPacks = {
  /** The 1000-level catalog before the 50-pack. */
  oldCatalog: readonly { hash: string; difficulty: Difficulty }[];
  /** The first 50-pack (packVersion 1). */
  fiftyPack: readonly PackMeta[];
  /** The thoughtful pack (packVersion 2), before the human-technique rebuild. */
  thoughtfulPack: readonly PackMeta[];
};

let legacyPacks: LegacyPacks | null = null;

/** Called by src/legacy-packs.ts when it loads. */
export function provideLegacyPacks(packs: LegacyPacks): void {
  legacyPacks = packs;
}

/**
 * True when this stored save still has to be carried onto the current pack,
 * which needs the old catalogs from src/legacy-packs.ts.
 */
export function saveNeedsLegacyPacks(raw: string | null): boolean {
  if (!raw) return false;
  const parsed = parseJson(raw);
  if (!parsed.ok) return false;
  const value = parsed.value;
  const version = typeof value.schemaVersion === "number" ? value.schemaVersion : typeof value.version === "number" ? value.version : 0;
  const progress = asRecord(value.progress);
  const packVersion = typeof progress?.packVersion === "number" ? progress.packVersion : 0;
  if (packVersion < 3) return true;
  return version < SCHEMA_VERSION && progress?.packConverted !== true;
}

/** Load the old catalogs if any of these stored saves needs them. */
export async function ensureLegacyPacks(...raws: (string | null)[]): Promise<void> {
  if (legacyPacks || !raws.some(saveNeedsLegacyPacks)) return;
  await import("./legacy-packs.ts");
}

/** How many levels the previous 1000-pack rule had opened. */
function legacyOpen(total: number, completed: number): number {
  const initial = Math.min(10, total);
  return Math.min(total, Math.max(initial, initial + 5 * completed));
}

/** Carry clear counts onto the 50-pack once. Points are left as they were. */
function convertPack(save: SaveFile, now: string): void {
  if (save.progress.packConverted) return;
  if (!legacyPacks) throw new LegacyPacksMissing();
  const totals: Record<Difficulty, number> = { normal: 0, hard: 0, ultra: 0 };
  const counts: Record<Difficulty, number> = { normal: 0, hard: 0, ultra: 0 };
  for (const meta of legacyPacks.oldCatalog) {
    totals[meta.difficulty] += 1;
    if (save.progress.cleared[meta.hash]) counts[meta.difficulty] += 1;
  }
  const floor: Partial<Record<Difficulty, number>> = {};
  for (const difficulty of ["normal", "hard", "ultra"] as const) {
    const cleared = counts[difficulty];
    floor[difficulty] = Math.min(50, legacyOpen(totals[difficulty], cleared));
    // The pack as it was then: the 番外 boards came later, so old clears never count for them.
    const metas = CATALOG.filter((meta) => meta.difficulty === difficulty && meta.level < EXTRA_FROM).sort((a, b) => a.level - b.level);
    for (const meta of metas.slice(0, Math.min(cleared, metas.length))) {
      if (!save.progress.cleared[meta.hash]) save.progress.cleared[meta.hash] = { firstClearedAt: now };
    }
  }
  save.progress.unlockFloor = floor;
  save.progress.packConverted = true;
  save.schemaVersion = SCHEMA_VERSION;
}

/**
 * Carry clear counts from one 50-pack to the next, once per pack version:
 * the first N levels of the new pack count as cleared, and an unfinished
 * board whose puzzle changed is dropped.
 */
function carryPack(save: SaveFile, from: readonly PackMeta[], to: readonly PackMeta[], version: number, now: string): void {
  if ((save.progress.packVersion ?? 0) >= version) return;
  if (!legacyPacks) throw new LegacyPacksMissing();
  const counts: Record<Difficulty, number> = { normal: 0, hard: 0, ultra: 0 };
  for (const meta of from) {
    if (save.progress.cleared[meta.hash]) counts[meta.difficulty] += 1;
  }
  for (const difficulty of ["normal", "hard", "ultra"] as const) {
    const metas = to.filter((meta) => meta.difficulty === difficulty && Number(meta.id.split("-")[1]) < EXTRA_FROM).sort((a, b) => Number(a.id.split("-")[1]) - Number(b.id.split("-")[1]));
    for (const meta of metas.slice(0, Math.min(counts[difficulty], metas.length))) {
      if (!save.progress.cleared[meta.hash]) save.progress.cleared[meta.hash] = { firstClearedAt: now };
    }
  }
  const previous = new Map(from.map((meta) => [meta.id, meta.hash]));
  for (const id of Object.keys(save.games)) {
    const oldHash = previous.get(id);
    const next = to.find((meta) => meta.id === id);
    if (oldHash && next && oldHash !== next.hash) delete save.games[id];
  }
  save.progress.packVersion = version;
}

/** 50-pack → thoughtful pack (2) → human-technique pack (3). */
function convertThoughtful(save: SaveFile, now: string): void {
  if ((save.progress.packVersion ?? 0) >= 3) return;
  if (!legacyPacks) throw new LegacyPacksMissing();
  carryPack(save, legacyPacks.fiftyPack, legacyPacks.thoughtfulPack, 2, now);
  carryPack(save, legacyPacks.thoughtfulPack, CATALOG, 3, now);
}

/** packVersion of a save that knows the ladder. */
const LADDER_PACK = 4;

/**
 * Once, when the three packs become one ladder: keep open every level the save could play
 * before. In each pack the player had cleared something in, the old rule (10 open, 10 more
 * per 10 clears, at least unlockFloor) opened a run of levels; the ladder floor reaches the
 * highest step any of them, or any unfinished board, landed on. Clears, boards, points and
 * ratings are keyed by puzzle, so they need nothing.
 */
function placeOnLadder(save: SaveFile): void {
  if ((save.progress.packVersion ?? 0) >= LADDER_PACK) return;
  const cleared = clearedPuzzleIds(save);
  let floor = save.progress.ladderFloor ?? 0;
  for (const difficulty of ["normal", "hard", "ultra"] as const) {
    const metas = CATALOG.filter((meta) => meta.difficulty === difficulty && meta.level < EXTRA_FROM);
    const done = metas.filter((meta) => cleared.has(meta.id)).length;
    if (done === 0) continue;
    const open = openLevelCount(metas.length, done, false, save.progress.unlockFloor[difficulty] ?? 0);
    for (const meta of metas) if (meta.level <= open) floor = Math.max(floor, meta.step);
  }
  for (const id of Object.keys(save.games)) {
    const meta = CATALOG.find((item) => item.id === id);
    if (meta) floor = Math.max(floor, meta.step);
  }
  save.progress.ladderFloor = floor;
  save.progress.packVersion = LADDER_PACK;
}

class LegacyPacksMissing extends Error {
  constructor() {
    super("legacy packs are not loaded");
  }
}

function readLastPlayed(value: unknown): Partial<Record<Difficulty, string>> {
  const record = asRecord(value);
  if (!record) return {};
  const played: Partial<Record<Difficulty, string>> = {};
  for (const difficulty of ["normal", "hard", "ultra"] as const) {
    const id = record[difficulty];
    if (typeof id === "string" && id.length > 0) played[difficulty] = id;
  }
  return played;
}

export function lastPlayedId(save: SaveFile, difficulty: Difficulty): string | null {
  const noted = save.progress.lastPlayed?.[difficulty];
  if (noted) return noted;
  if (save.lastPuzzleId?.startsWith(`${difficulty}-`)) return save.lastPuzzleId;
  const keys = Object.keys(save.games).filter((id) => id.startsWith(`${difficulty}-`));
  return keys.length > 0 ? keys[keys.length - 1]! : null;
}

function readFloor(value: unknown): Partial<Record<Difficulty, number>> {
  const record = asRecord(value);
  if (!record) return {};
  const floor: Partial<Record<Difficulty, number>> = {};
  for (const difficulty of ["normal", "hard", "ultra"] as const) {
    const count = record[difficulty];
    if (typeof count === "number" && Number.isFinite(count) && count > 0) floor[difficulty] = count;
  }
  return floor;
}

function missingPieces(raw: Record<string, unknown>): boolean {
  return !raw.wallet || !raw.avatars || !raw.accessories || !raw.feedback || !raw.ratings || !raw.progress;
}

function readClear(value: unknown, now: string): ClearEntry | null {
  const raw = asRecord(value);
  if (!raw) return null;
  const entry: ClearEntry = { firstClearedAt: typeof raw.firstClearedAt === "string" ? raw.firstClearedAt : now };
  if (typeof raw.bestMs === "number") entry.bestMs = raw.bestMs;
  else if (typeof raw.elapsedMs === "number") entry.bestMs = raw.elapsedMs;
  if (typeof raw.hintsUsed === "number") entry.hintsUsed = raw.hintsUsed;
  return entry;
}

function readRating(value: unknown, now: string): RatingRecord | null {
  const raw = asRecord(value);
  if (!raw) return null;
  if (raw.rating !== "good" && raw.rating !== "ok" && raw.rating !== "bad") return null;
  const record = {
    rating: raw.rating,
    reasons: stringList(raw.reasons).slice(0, 8),
    text: typeof raw.text === "string" ? raw.text.slice(0, 200) : "",
    at: typeof raw.at === "string" ? raw.at : now,
    ...(typeof raw.sentAt === "string" ? { sentAt: raw.sentAt } : {}),
  } as RatingRecord & Record<string, unknown>;
  for (const [key, item] of Object.entries(raw)) {
    if (!(key in record)) record[key] = item;
  }
  return record;
}

function readEquipped(value: unknown): Equipped {
  const raw = asRecord(value);
  const equipped: Equipped & Record<string, unknown> = {};
  if (!raw) return equipped;
  for (const [key, item] of Object.entries(raw)) {
    if (typeof item === "string") equipped[key] = item;
  }
  return equipped;
}

function readSettings(value: unknown): Settings {
  const raw = asRecord(value) ?? {};
  return keepUnknown({ ...DEFAULT_SETTINGS, ...filterSettings(raw) } as Settings, raw, new Set(["shade", "conflicts", "vibrate", "sound", "autoMark", "autoMarkGivens", "regionLetters"]));
}

function filterSettings(raw: Record<string, unknown>): Partial<Settings> {
  const settings: Partial<Settings> = {};
  if (typeof raw.shade === "boolean") settings.shade = raw.shade;
  if (typeof raw.conflicts === "boolean") settings.conflicts = raw.conflicts;
  if (typeof raw.vibrate === "boolean") settings.vibrate = raw.vibrate;
  if (typeof raw.sound === "boolean") settings.sound = raw.sound;
  if (typeof raw.autoMark === "boolean") settings.autoMark = raw.autoMark;
  if (typeof raw.autoMarkGivens === "boolean") settings.autoMarkGivens = raw.autoMarkGivens;
  if (typeof raw.regionLetters === "boolean") settings.regionLetters = raw.regionLetters;
  return settings;
}

function readDaily(value: unknown): Record<string, DailyDay> {
  const raw = asRecord(value);
  if (!raw) return {};
  const days: Record<string, DailyDay> = {};
  for (const [day, value] of Object.entries(raw)) {
    const item = asRecord(value);
    if (!item || typeof item.source !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    days[day] = {
      ...item,
      source: item.source,
      ...(typeof item.clearedAt === "string" ? { clearedAt: item.clearedAt } : {}),
      ...(typeof item.ms === "number" ? { ms: item.ms } : {}),
    } as DailyDay;
  }
  return days;
}

function readRandom(value: unknown): Record<string, RandomEntry> {
  const raw = asRecord(value);
  if (!raw) return {};
  const entries: Record<string, RandomEntry> = {};
  for (const [id, value] of Object.entries(raw)) {
    const item = asRecord(value);
    if (!item || !isRandomId(id) || typeof item.day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(item.day) || typeof item.at !== "string") continue;
    entries[id] = {
      day: item.day,
      at: item.at,
      ...(typeof item.clearedAt === "string" ? { clearedAt: item.clearedAt } : {}),
      ...(typeof item.ms === "number" ? { ms: item.ms } : {}),
    };
  }
  return entries;
}

function readGames(value: unknown): Record<string, GameRecord> {
  const raw = asRecord(value);
  if (!raw) return {};
  const games: Record<string, GameRecord> = {};
  for (const [id, value] of Object.entries(raw)) {
    const game = asRecord(value);
    if (!game || !Array.isArray(game.user)) continue;
    games[id] = game as unknown as GameRecord;
  }
  return games;
}

function readLegacyClears(value: unknown): Record<string, { elapsedMs?: number; hintsUsed?: number }> {
  const raw = asRecord(value) ?? {};
  const cleared: Record<string, { elapsedMs?: number; hintsUsed?: number }> = {};
  for (const [id, value] of Object.entries(raw)) {
    const item = asRecord(value);
    if (!item) continue;
    cleared[id] = {
      ...(typeof item.elapsedMs === "number" ? { elapsedMs: item.elapsedMs } : {}),
      ...(typeof item.hintsUsed === "number" ? { hintsUsed: item.hintsUsed } : {}),
    };
  }
  return cleared;
}

function keepUnknown<T>(target: T, source: Record<string, unknown>, known: readonly string[] | ReadonlySet<string> = KNOWN_TOP): T {
  const skip = known instanceof Set ? known : new Set(known);
  const box = target as Record<string, unknown>;
  for (const [key, value] of Object.entries(source)) {
    if (!skip.has(key)) box[key] = value;
  }
  return target;
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item) => typeof item === "string");
}

function readId(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function isEarn(value: unknown): boolean {
  const raw = asRecord(value);
  return Boolean(raw && typeof raw.puzzleId === "string" && typeof raw.points === "number" && typeof raw.at === "string");
}

function isOutbox(value: unknown): boolean {
  const raw = asRecord(value);
  return Boolean(raw && typeof raw.puzzleId === "string" && (raw.rating === "good" || raw.rating === "ok" || raw.rating === "bad"));
}

function parseJson(raw: string): { ok: true; value: Record<string, unknown> } | { ok: false } {
  try {
    const value = JSON.parse(raw) as unknown;
    const record = asRecord(value);
    if (!record) return { ok: false };
    return { ok: true, value: record };
  } catch {
    return { ok: false };
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `install-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
}

function stamp(now: string): string {
  return now.replace(/[:.]/g, "-");
}

export function applyPlan(store: Store, plan: LoadPlan): void {
  if (plan.readOnly) return;
  for (const write of plan.writes) store.setItem(write.key, write.value);
}
