import { STORAGE_PREFIX } from "../env.ts";
import { readItem, removeItem, writeItem } from "../local-store.ts";
import { mergeSaves } from "../merge-saves.ts";
import { forgetRanking, publishSoon, rankingAccountChanged } from "../ranking/ranking.ts";
import { loadSave, onSaveWritten, replaceSave, storeSave, type SaveFile } from "../storage.ts";
import { NotSignedIn, SignInCancelled, type Backend } from "./backend.ts";
import { encodeCloud, NewerCloudSave, readCloud, reconcile, summary } from "./reconcile.ts";

/**
 * Carrying the save across devices (docs/save-sync.md). The save on the device stays the one the
 * game plays from; a player who signs in with Google also gets a copy in the cloud, and every
 * sync joins the two (src/merge-saves.ts) so nothing earned on either side is lost.
 *
 * This file is in the first screen's code and stays small: Firebase itself loads only when the
 * player opens sign-in or has signed in on this device before.
 */

export const SYNC_KEY = `${STORAGE_PREFIX}-sync-v1`;
/** After the game writes, wait this long for more before syncing, so a run of moves is one write. */
const QUIET_MS = 30_000;

type Linked = { lastSyncAt: string | null };

export type SyncStatus =
  | { state: "off" }
  | { state: "idle" | "syncing"; lastSyncAt: string | null }
  | { state: "failed"; lastSyncAt: string | null; message: string };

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
  const raw = readItem(SYNC_KEY);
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

let status: SyncStatus = readLinked() ? { state: "idle", lastSyncAt: readLinked()?.lastSyncAt ?? null } : { state: "off" };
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

/** Joins this device's save with the cloud copy. Does nothing when the player has not signed in. */
export function syncNow(): Promise<void> {
  if (!readLinked()) return Promise.resolve();
  running ??= runSync().finally(() => {
    running = null;
  });
  return running;
}

async function runSync(): Promise<void> {
  const lastSyncAt = readLinked()?.lastSyncAt ?? null;
  setStatus({ state: "syncing", lastSyncAt });
  try {
    const cloud = await backend();
    let changed: SaveFile | null = null;
    await cloud.exchange(async (payload) => {
      const remote = payload ? await readCloud(payload) : null;
      const result = reconcile(loadSave(), remote);
      changed = result.local;
      return result.upload ? encodeCloud(result.upload) : null;
    });
    if (changed) keepLocally(changed);
    const at = new Date().toISOString();
    writeLinked({ lastSyncAt: at });
    setStatus({ state: "idle", lastSyncAt: at });
  } catch (error) {
    if (error instanceof NotSignedIn) {
      // Signed out elsewhere (or the sign-in expired): stop until the player signs in again.
      writeLinked(null);
      setStatus({ state: "off" });
      return;
    }
    setStatus({ state: "failed", lastSyncAt, message: failure(error) });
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
  try {
    cloud = await backend();
    await cloud.signIn();
  } catch (error) {
    if (error instanceof SignInCancelled) return "ログインをやめました。";
    return "ログインできませんでした。通信を確かめて、もう一度お試しください。";
  }
  setStatus({ state: "syncing", lastSyncAt: null });
  let outcome: string | null = null;
  try {
    await cloud.exchange(async (payload) => {
      const local = loadSave();
      const remote = payload ? await readCloud(payload) : null;
      let choice: FirstLinkChoice = "merge";
      if (remote && summary(remote).clears > 0 && summary(local).clears > 0) choice = await ask({ device: summary(local), cloud: summary(remote) });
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
    setStatus({ state: "off" });
    await cloud.signOut().catch(() => undefined);
    return failure(error);
  }
  if (outcome === "cancel") {
    await cloud.signOut().catch(() => undefined);
    setStatus({ state: "off" });
    return "引き継ぎをやめました。";
  }
  const at = new Date().toISOString();
  writeLinked({ lastSyncAt: at });
  setStatus({ state: "idle", lastSyncAt: at });
  for (const listener of localListeners) listener();
  rankingAccountChanged();
  void publishSoon();
  return null;
}

/** Stops syncing on this device. The save here stays as it is. */
export async function signOutOfSync(): Promise<void> {
  writeLinked(null);
  // The ranking entry belongs to the account; a device that logged out stops sending to it.
  forgetRanking();
  setStatus({ state: "off" });
  try {
    await (await backend()).signOut();
  } catch {
    // Already signed out, or offline: this device stops syncing either way.
  }
}

/** Deletes the cloud copy and stops syncing. The save on this device stays. */
export async function deleteCloudSave(): Promise<string | null> {
  try {
    await (await backend()).deleteCloud();
  } catch (error) {
    if (!(error instanceof NotSignedIn)) return "消せませんでした。通信を確かめて、もう一度お試しください。";
  }
  writeLinked(null);
  forgetRanking();
  setStatus({ state: "off" });
  return null;
}

let started = false;

/**
 * Syncs when the app opens, a while after the game writes, and when the player leaves the page
 * (the moment a phone is most likely to be put down). Only on devices that signed in.
 */
export function startAutoSync(): void {
  if (started) return;
  started = true;
  let timer: number | undefined;
  const soon = () => {
    if (!readLinked()) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void syncNow(), QUIET_MS);
  };
  onSaveWritten(soon);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "hidden" || !readLinked()) return;
    window.clearTimeout(timer);
    void syncNow();
  });
  window.addEventListener("online", () => void syncNow());
  void syncNow();
}
