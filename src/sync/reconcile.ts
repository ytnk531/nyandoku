import { mergeSaves } from "../merge-saves.ts";
import { planImport, type SaveFile } from "../storage.ts";

/**
 * The cloud copy is the save as JSON, gzip-packed and base64-encoded where the browser can
 * (`g1:`), else plain (`j1:`). Undo history stays on the device: it is most of a save's size and
 * means nothing on another one.
 */
export async function encodeCloud(save: SaveFile): Promise<string> {
  const json = JSON.stringify(forCloud(save));
  if (typeof CompressionStream === "undefined") return `j1:${json}`;
  const stream = new Blob([json]).stream().pipeThrough(new CompressionStream("gzip"));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return `g1:${btoa(binary)}`;
}

export async function decodeCloud(payload: string): Promise<string> {
  if (payload.startsWith("j1:")) return payload.slice(3);
  if (!payload.startsWith("g1:")) throw new Error("unknown cloud format");
  const binary = atob(payload.slice(3));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).text();
}

/**
 * The save as it goes to the cloud: boards without their undo history, and without this device's
 * own id (each device keeps its own; src/merge-saves.ts takes it from the device's side).
 */
export function forCloud(save: SaveFile): SaveFile {
  const games: SaveFile["games"] = {};
  for (const [id, game] of Object.entries(save.games)) games[id] = { ...game, history: [] };
  return { ...save, games, feedback: { ...save.feedback, installId: "" } };
}

export class NewerCloudSave extends Error {
  constructor() {
    super("cloud save is from a newer app");
  }
}

/** Reads a cloud copy into a save of this app's version (older ones are migrated as on load). */
export async function readCloud(payload: string, now?: string): Promise<SaveFile> {
  const plan = planImport(await decodeCloud(payload), now);
  if ("error" in plan) throw new Error(plan.error);
  if (plan.readOnly) throw new NewerCloudSave();
  return plan.save;
}

export type Reconciled = {
  /** What this device should hold now (null: what it has is already that). */
  local: SaveFile | null;
  /** What the cloud should hold now (null: it already holds that). */
  upload: SaveFile | null;
};

/**
 * Joins this device's save with the cloud copy (src/merge-saves.ts). A board both sides have in
 * the same state keeps this device's undo history, which the cloud copy does not carry.
 */
export function reconcile(local: SaveFile, remote: SaveFile | null, now?: string): Reconciled {
  // With no cloud copy yet, joining the save with itself still balances its points log
  // (src/merge-saves.ts), so the first upload is already in the form every later sync keeps.
  const merged = mergeSaves(local, remote ?? local, now);
  for (const [id, game] of Object.entries(merged.games)) {
    const mine = local.games[id];
    if (mine && JSON.stringify(mine.user) === JSON.stringify(game.user)) merged.games[id] = { ...game, history: mine.history };
  }
  const same = (a: SaveFile, b: SaveFile) => JSON.stringify(a) === JSON.stringify(b);
  return {
    local: same(merged, local) ? null : merged,
    upload: remote && same(forCloud(merged), forCloud(remote)) ? null : merged,
  };
}

/** What the first-link question shows for each side. */
export function summary(save: SaveFile): { clears: number; points: number } {
  return { clears: Object.keys(save.progress.cleared).length, points: save.wallet.points };
}
