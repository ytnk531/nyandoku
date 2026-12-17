import { STORAGE_PREFIX } from "../env.ts";
import { readItem, removeItem, writeItem } from "../local-store.ts";
import { loadSave, onSaveWritten } from "../storage.ts";
import type { RankingBackend } from "../sync/backend.ts";
import { allowedPoints, entryFor, type RankingEntry, type RankingRow } from "./score.ts";

/** What the device keeps: that it joined, and the entry it sent last (so an unchanged score is not sent again). */
type Joined = { sent: string };

/**
 * Taking part in the ranking (docs/ranking.md). Joining is the player's choice; from then on the
 * device sends its score a while after the game writes, like the save sync does. This file is in
 * the first screen's code and stays small: Firebase loads only for a player who has joined or
 * opens the ranking.
 */

export const RANKING_KEY = `${STORAGE_PREFIX}-ranking-v1`;
const QUIET_MS = 30_000;
export const BOARD_SIZE = 50;

function loadBackend(): Promise<RankingBackend> {
  const module = import.meta.env.VITE_SYNC_FAKE === "1" ? import("../sync/fake.ts") : import("../sync/firebase.ts");
  return module.then((loaded) => loaded.ranking);
}

let backendPromise: Promise<RankingBackend> | null = null;
function backend(): Promise<RankingBackend> {
  backendPromise ??= loadBackend().catch((error: unknown) => {
    backendPromise = null;
    throw error;
  });
  return backendPromise;
}

export function rankingJoined(): boolean {
  return readItem(RANKING_KEY) !== null;
}

function readJoined(): Joined | null {
  const raw = readItem(RANKING_KEY);
  if (raw === null) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<Joined>;
    return { sent: typeof parsed.sent === "string" ? parsed.sent : "" };
  } catch {
    return { sent: "" };
  }
}

function setJoined(joined: Joined | null): void {
  if (joined) writeItem(RANKING_KEY, JSON.stringify(joined));
  else removeItem(RANKING_KEY);
}

/** The entry as it would be sent now, before the per-write rise limit (which depends on the stored entry). */
function wanted(id: string): RankingEntry {
  const entry = entryFor(loadSave(), id);
  return { ...entry, points: allowedPoints(entry.points, Date.now(), null) };
}

async function publish(): Promise<void> {
  const cloud = await backend();
  const sent = await cloud.publish((id, previous) => {
    const entry = wanted(id);
    return { ...entry, points: allowedPoints(entry.points, Date.now(), previous ? { points: previous.points, at: previous.at } : null) };
  });
  const { id, ...entry } = sent;
  setJoined({ sent: JSON.stringify({ id, ...entry }) });
}

function sentId(sent: string): string | null {
  try {
    const parsed = JSON.parse(sent) as { id?: unknown };
    return typeof parsed.id === "string" ? parsed.id : null;
  } catch {
    return null;
  }
}

let running: Promise<void> | null = null;

/** Sends this device's score when it changed since the last send. Quietly gives up on failure. */
export function publishSoon(): Promise<void> {
  if (!rankingJoined()) return Promise.resolve();
  running ??= (async () => {
    try {
      const sent = readJoined()?.sent ?? "";
      const id = sentId(sent);
      if (id && sent === JSON.stringify({ id, ...wanted(id) })) return;
      await publish();
    } catch {
      // Offline, or written a moment ago: the next write or visit tries again.
    } finally {
      running = null;
    }
  })();
  return running;
}

/** Joins and sends the score at once. Returns an error message for the player, or null. */
export async function joinRanking(): Promise<string | null> {
  try {
    await publish();
    return null;
  } catch {
    return "参加できませんでした。通信を確かめて、もう一度お試しください。";
  }
}

/** Takes this player's entry off the board. Returns an error message, or null. */
export async function leaveRanking(): Promise<string | null> {
  try {
    await (await backend()).leave();
  } catch {
    return "参加をやめられませんでした。通信を確かめて、もう一度お試しください。";
  }
  setJoined(null);
  return null;
}

/** Logging out of sync: stop sending from this device (the account's entry stays on the board). */
export function forgetRanking(): void {
  setJoined(null);
}

/** Signed in to Google: the entry may now live under another id, so send it again next time. */
export function rankingAccountChanged(): void {
  if (rankingJoined()) setJoined({ sent: "" });
}

/**
 * The id the ranking backend is signed in as on this device, or null. Only for a device that
 * joined, so Firebase still loads only for players who use the ranking.
 */
export async function signedInRankingId(worthAsking: (id: string) => boolean = () => true): Promise<string | null> {
  if (!rankingJoined()) return null;
  // The id this device last sent as: only to skip the network for players it cannot matter for.
  // Never trusted to give anything; the answer below comes from the signed-in account.
  const last = sentId(readJoined()?.sent ?? "");
  if (last && !worthAsking(last)) return null;
  return (await (await backend()).mine())?.id ?? null;
}

export type Board = { rows: RankingRow[]; me: { row: RankingRow; rank: number } | null };

/** The top of the board and where this player stands. */
export async function loadBoard(): Promise<Board> {
  const cloud = await backend();
  const [stored, mine] = await Promise.all([cloud.top(BOARD_SIZE), cloud.mine()]);
  const rows = stored.map(({ at: _at, ...row }) => row as RankingRow);
  // Joined on another device signed in to the same Google account: this one joins too.
  if (mine?.entry && !rankingJoined()) setJoined({ sent: "" });
  if (!mine?.entry || !rankingJoined()) return { rows, me: null };
  const { at: _at, ...entry } = mine.entry;
  const row = { ...entry, id: mine.id } as RankingRow;
  return { rows, me: { row, rank: (await cloud.above(entry.points)) + 1 } };
}

let started = false;

/** Sends the score a while after the game writes, when the page is put away, and on start. */
export function startRankingPublish(): void {
  if (started) return;
  started = true;
  let timer: number | undefined;
  onSaveWritten(() => {
    if (!rankingJoined()) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void publishSoon(), QUIET_MS);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "hidden" || !rankingJoined()) return;
    window.clearTimeout(timer);
    void publishSoon();
  });
  void publishSoon();
}
