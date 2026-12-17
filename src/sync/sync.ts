import { STORAGE_PREFIX } from "../env.ts";
import { readItem, removeItem, writeItem } from "../local-store.ts";
import { mergeSaves } from "../merge-saves.ts";
import { forgetRanking, publishSoon, rankingAccountChanged } from "../ranking/ranking.ts";
import { loadSave, onSaveWritten, replaceSave, storeSave, type SaveFile } from "../storage.ts";
import { NotSignedIn, SignInCancelled, type Backend } from "./backend.ts";
import { encodeCloud, NewerCloudSave, readCloud, reconcile, summary } from "./reconcile.ts";

/**
 * The save on the server (docs/server-data.md) and across devices (docs/save-sync.md). The save
 * on the device stays the one the game plays from; every player also gets a copy on the server
 * (double write while the move to the server is under way): under their Google account when they
 * signed in, else under an anonymous account this device makes once it has progress. Every sync
 * joins the two (src/merge-saves.ts) so nothing earned on either side is lost.
 *
 * This file is in the first screen's code and stays small: Firebase itself loads only when the
 * player opens sign-in or has signed in on this device before.
 */

export const SYNC_KEY = `${STORAGE_PREFIX}-sync-v1`;
/** The anonymous server copy's last sync, like SYNC_KEY is the Google one's. */
export const SERVER_COPY_KEY = `${STORAGE_PREFIX}-server-copy-v1`;
/** Set when the player deleted their server copy: nothing is written to the server until they turn it back on. */
export const SERVER_OFF_KEY = `${STORAGE_PREFIX}-server-copy-off`;
/** The first sync of an anonymous copy waits this long after the app opens, to leave the first screen alone. */
const ANON_START_MS = 4_000;
/** After the game writes, wait this long for more before syncing, so a run of moves is one write. */
const QUIET_MS = 30_000;

type Linked = { lastSyncAt: string | null };

/** Whose server copy this device writes: the Google account's, an anonymous one's, or none. */
export type SyncAccount = "google" | "anonymous";

export type SyncStatus =
  | { state: "off" }
  | { state: "idle" | "syncing"; account: SyncAccount; lastSyncAt: string | null }
  | { state: "failed"; account: SyncAccount; lastSyncAt: string | null; message: string };

export type FirstLinkChoice = "merge" | "cloud" | "cancel";
export type FirstLinkQuestion = { device: { clears: number; points: number }; cloud: { clears: number; points: number } };

function loadBackend(): Promise<Backend> {
  const module = import.meta.env.VITE_SYNC_FAKE === "1" ? import("./fake.ts") : import("./firebase.ts");
  return module.then((loaded) => loaded.default);
}

let backendPromise: Promise<Backend> | null = null;
function backend(): Promise<Backend> {
  backendPromise ??= loadBackend().catch((error: unknown) => {
    backendPromise = null;
    throw error;
  });
  return backendPromise;
}

function readLinked(): Linked | null {
  return readSynced(SYNC_KEY);
}

function readSynced(key: string): Linked | null {
  const raw = readItem(key);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<Linked>;
    return { lastSyncAt: typeof parsed.lastSyncAt === "string" ? parsed.lastSyncAt : null };
  } catch {
    return { lastSyncAt: null };
  }
}

function writeLinked(linked: Linked | null): void {
  if (linked) writeItem(SYNC_KEY, JSON.stringify(linked));
  else removeItem(SYNC_KEY);
}

function account(): SyncAccount | null {
  if (readLinked()) return "google";
  if (readItem(SERVER_OFF_KEY) !== null) return null;
  return "anonymous";
}

function keyFor(kind: SyncAccount): string {
  return kind === "google" ? SYNC_KEY : SERVER_COPY_KEY;
}

function restingStatus(): SyncStatus {
  const kind = account();
  return kind ? { state: "idle", account: kind, lastSyncAt: readSynced(keyFor(kind))?.lastSyncAt ?? null } : { state: "off" };
}

/** Whether the save holds anything worth an account on the server (a first visit that left at once does not). */
export function hasProgress(save: SaveFile): boolean {
  return Object.keys(save.progress.cleared).length > 0 || Object.keys(save.games).length > 0 || Object.keys(save.daily).length > 0 || Object.keys(save.random).length > 0 || save.wallet.points > 0;
}

let status: SyncStatus = restingStatus();
const statusListeners = new Set<(status: SyncStatus) => void>();
const localListeners = new Set<() => void>();

function setStatus(next: SyncStatus): void {
  status = next;
  for (const listener of statusListeners) listener(status);
}

export function syncStatus(): SyncStatus {
  return status;
}

export function onSyncStatus(listener: (status: SyncStatus) => void): () => void {
  statusListeners.add(listener);
  return () => statusListeners.delete(listener);
}

/** Called when a sync changed the save on this device, so the screen can read it again. */
export function onSyncedLocally(listener: () => void): () => void {
  localListeners.add(listener);
  return () => localListeners.delete(listener);
}

function failure(error: unknown): string {
  if (error instanceof NewerCloudSave) return "ほかの端末で新しい版のアプリが使われています。アプリを更新すると同期できます。";
  if (typeof navigator !== "undefined" && navigator.onLine === false) return "オフラインのため同期できませんでした。つながったら同期します。";
  return "同期できませんでした。あとでもう一度試します。";
}

/** Stores a joined save, folding in anything the game wrote while the cloud was being read. */
function keepLocally(save: SaveFile): void {
  storeSave(mergeSaves(loadSave(), save));
  for (const listener of localListeners) listener();
  void publishSoon();
}

let running: Promise<void> | null = null;

/**
 * Joins this device's save with its server copy. Does nothing when the player turned the server
 * copy off, or (without Google) while the save holds no progress yet.
 */
export function syncNow(): Promise<void> {
  const kind = account();
  if (!kind || (kind === "anonymous" && !hasProgress(loadSave()))) return Promise.resolve();
  running ??= runSync(kind).finally(() => {
    running = null;
  });
  return running;
}

async function runSync(kind: SyncAccount): Promise<void> {
  const key = keyFor(kind);
  const lastSyncAt = readSynced(key)?.lastSyncAt ?? null;
  setStatus({ state: "syncing", account: kind, lastSyncAt });
  try {
    const cloud = await backend();
    let changed: SaveFile | null = null;
    const update = async (payload: string | null) => {
      const remote = payload ? await readCloud(payload) : null;
      const result = reconcile(loadSave(), remote);
      changed = result.local;
      return result.upload ? encodeCloud(result.upload) : null;
    };
    if (kind === "google") await cloud.exchange(update);
    else await cloud.exchangeAnonymous(update);
    if (changed) keepLocally(changed);
    const at = new Date().toISOString();
    writeItem(key, JSON.stringify({ lastSyncAt: at } satisfies Linked));
    setStatus({ state: "idle", account: kind, lastSyncAt: at });
  } catch (error) {
    if (error instanceof NotSignedIn) {
      // Google: signed out elsewhere (or the sign-in expired), so stop until the player signs in
      // again and write anonymously meanwhile. Anonymous: a Google account is signed in here
      // without this device having linked to it; leave it alone rather than join saves unasked.
      if (kind === "google") writeLinked(null);
      setStatus(restingStatus());
      return;
    }
    setStatus({ state: "failed", account: kind, lastSyncAt, message: failure(error) });
  }
}

/**
 * Signs in and makes the first sync. When both this device and the cloud already hold progress,
 * `ask` lets the player choose between joining them and taking the cloud's; either way this
 * device's save is kept as an import backup, so 「読み込む前のデータに戻す」 brings it back.
 * Returns an error message for the player, or null.
 */
export async function signInAndLink(ask: (question: FirstLinkQuestion) => Promise<FirstLinkChoice>): Promise<string | null> {
  let cloud: Backend;
  let keptAnonymous = false;
  try {
    cloud = await backend();
    ({ keptAnonymous } = await cloud.signIn());
  } catch (error) {
    if (error instanceof SignInCancelled) return "ログインをやめました。";
    return "ログインできませんでした。通信を確かめて、もう一度お試しください。";
  }
  setStatus({ state: "syncing", account: "google", lastSyncAt: null });
  let outcome: string | null = null;
  try {
    await cloud.exchange(async (payload) => {
      const local = loadSave();
      const remote = payload ? await readCloud(payload) : null;
      let choice: FirstLinkChoice = "merge";
      // The account's copy is this device's own anonymous one when the account took it over: nothing to ask.
      if (!keptAnonymous && remote && summary(remote).clears > 0 && summary(local).clears > 0) choice = await ask({ device: summary(local), cloud: summary(remote) });
      if (choice === "cancel") {
        outcome = "cancel";
        return null;
      }
      const next = choice === "cloud" && remote ? { ...remote, feedback: { ...remote.feedback, installId: local.feedback.installId } } : reconcile(local, remote).local ?? local;
      if (JSON.stringify(next) !== JSON.stringify(local)) replaceSave(JSON.stringify(next));
      const result = reconcile(next, remote);
      return result.upload ? encodeCloud(result.upload) : null;
    });
  } catch (error) {
    await cloud.signOut().catch(() => undefined);
    setStatus(restingStatus());
    return failure(error);
  }
  if (outcome === "cancel") {
    await cloud.signOut().catch(() => undefined);
    setStatus(restingStatus());
    return "引き継ぎをやめました。";
  }
  const at = new Date().toISOString();
  writeLinked({ lastSyncAt: at });
  setStatus({ state: "idle", account: "google", lastSyncAt: at });
  for (const listener of localListeners) listener();
  rankingAccountChanged();
  void publishSoon();
  return null;
}

/**
 * Stops syncing with the Google account on this device. The save here stays as it is, and its
 * server copy carries on under a new anonymous account from the next write.
 */
export async function signOutOfSync(): Promise<void> {
  writeLinked(null);
  removeItem(SERVER_COPY_KEY);
  // The ranking entry belongs to the account; a device that logged out stops sending to it.
  forgetRanking();
  try {
    await (await backend()).signOut();
  } catch {
    // Already signed out, or offline: this device stops syncing either way.
  }
  setStatus(restingStatus());
}

/**
 * Deletes this player's server copy (the Google account's, or this device's anonymous one) and
 * the ranking entry, and stops writing to the server until the player turns it back on. The save
 * on this device stays.
 */
export async function deleteCloudSave(): Promise<string | null> {
  const kind = account();
  try {
    const cloud = await backend();
    if (kind === "google") await cloud.deleteCloud();
    else await cloud.deleteAnonymous();
  } catch (error) {
    if (!(error instanceof NotSignedIn)) return "消せませんでした。通信を確かめて、もう一度お試しください。";
  }
  writeLinked(null);
  removeItem(SERVER_COPY_KEY);
  writeItem(SERVER_OFF_KEY, new Date().toISOString());
  forgetRanking();
  setStatus({ state: "off" });
  return null;
}

/** Writes to the server again after the player deleted their copy there. */
export function resumeServerCopy(): Promise<void> {
  removeItem(SERVER_OFF_KEY);
  setStatus(restingStatus());
  return syncNow();
}

let started = false;

/**
 * Syncs when the app opens, a while after the game writes, and when the player leaves the page
 * (the moment a phone is most likely to be put down). Every device with progress does, unless the
 * player deleted their server copy; Firebase itself loads only once a sync runs.
 */
export function startAutoSync(): void {
  if (started) return;
  started = true;
  let timer: number | undefined;
  const soon = () => {
    if (!account()) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void syncNow(), QUIET_MS);
  };
  onSaveWritten(soon);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "hidden" || !account()) return;
    window.clearTimeout(timer);
    void syncNow();
  });
  window.addEventListener("online", () => void syncNow());
  if (account() === "google") void syncNow();
  else window.setTimeout(() => void syncNow(), ANON_START_MS);
}
