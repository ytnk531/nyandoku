import { STORAGE_PREFIX } from "./env.ts";
import { readItem, writeItem } from "./local-store.ts";
export { boardKey } from "./game/board-key.ts";

/**
 * Opt-in anonymous counts (docs/stats.md). Only after the player says yes, and only these
 * coarse events go to GoatCounter: a ladder level started, cleared (with a time band), lost or
 * hinted; today's puzzle started or cleared; and the app opened, with how many days ago the
 * player first played, in bands. The level paths carry the ladder step and a short key of the
 * board (not of the player). No player ids, no boards, no exact times. Nothing is sent when the
 * build has no site, when the player has not said yes, or from an automated browser.
 */

export const STATS_CONSENT_KEY = `${STORAGE_PREFIX}-stats-consent`;
const OPEN_SENT_KEY = `${STORAGE_PREFIX}-stats-open-day`;
/** Clears before the question is asked, so a new player first gets to play. */
export const ASK_AFTER_CLEARS = 3;

export type Consent = "yes" | "no" | null;

export function statsSite(value: string | undefined = import.meta.env.VITE_STATS_SITE): string | null {
  const raw = value?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" ? url.origin : null;
  } catch {
    return null;
  }
}

export const STATS_SITE = statsSite();

export function readConsent(): Consent {
  const value = readItem(STATS_CONSENT_KEY);
  return value === "yes" || value === "no" ? value : null;
}

export function writeConsent(value: "yes" | "no"): void {
  writeItem(STATS_CONSENT_KEY, value);
}

function automated(): boolean {
  return typeof navigator !== "undefined" && navigator.webdriver === true;
}

/** True when the home screen should ask: a site is set, no answer yet, a few clears done, a real browser. */
export function shouldAsk(clears: number, site: string | null = STATS_SITE, consent: Consent = readConsent()): boolean {
  return site !== null && consent === null && clears >= ASK_AFTER_CLEARS && !automated();
}

/** Clear time, in bands fine enough to check the difficulty model and wide enough to say nothing about one person. */
export function timeBand(ms: number): string {
  const minutes = ms / 60000;
  const edges = [1, 2, 3, 5, 7, 10, 15, 20, 30, 40];
  let low = 0;
  for (const edge of edges) {
    if (minutes < edge) return `${low}-${edge}m`;
    low = edge;
  }
  return "40m+";
}

/** Days since the save was made, in bands, for "do players come back". */
export function dayBand(days: number): string {
  if (days < 1) return "day-0";
  if (days < 2) return "day-1";
  if (days < 3) return "day-2";
  if (days < 7) return "day-3-6";
  if (days < 14) return "day-7-13";
  if (days < 30) return "day-14-29";
  return "day-30+";
}

export type LevelEvent = "start" | "clear" | "over" | "hint" | "stall" | "rate";

/**
 * The counted path: /level/023/k3x9ab/clear/3-5m, /daily/start, ... A "stall" is sent with a clear:
 * the longest stretch without a new right cat, in the same bands as the clear time
 * (/level/023/k3x9ab/stall/1-2m). It checks the difficulty model's hardest hunt per level.
 * "rate" is the player's own GOOD / ふつう / BAD after a clear (/level/023/k3x9ab/rate/good): the
 * only direct check of the fun score (ねこ心拍, src/game/experience.ts).
 */
export function levelPath(step: number | "daily", event: LevelEvent, ms?: number, key?: string, rating?: "good" | "ok" | "bad"): string {
  const base = step === "daily" ? "/daily" : `/level/${String(step).padStart(3, "0")}${key ? `/${key}` : ""}`;
  if (event === "rate") return `${base}/rate/${rating ?? "ok"}`;
  return (event === "clear" || event === "stall") && ms !== undefined ? `${base}/${event}/${timeBand(ms)}` : `${base}/${event}`;
}

export function countUrl(site: string, path: string): string {
  const query = new URLSearchParams({ p: path, e: "true", rnd: Math.random().toString(36).slice(2, 8) });
  return `${site}/count?${query.toString()}`;
}

type Sender = (url: string) => void;

const fetchSender: Sender = (url) => {
  void fetch(url, { mode: "no-cors", credentials: "omit", keepalive: true, referrerPolicy: "no-referrer", cache: "no-store" }).catch(() => {
    // Counting is best effort; the game never waits on it or shows its errors.
  });
};

let sender: Sender = fetchSender;

/** Tests swap the network for a list. */
export function setStatsSender(next: Sender | null): void {
  sender = next ?? fetchSender;
}

export function count(path: string, site: string | null = STATS_SITE): boolean {
  if (site === null || readConsent() !== "yes" || automated()) return false;
  sender(countUrl(site, path));
  return true;
}

/** Once per local day: the app was opened, and how long ago this player started. */
export function countOpen(createdAt: string, now = new Date()): boolean {
  const today = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
  if (readItem(OPEN_SENT_KEY) === today) return false;
  const started = Date.parse(createdAt);
  const days = Number.isFinite(started) ? Math.floor((now.getTime() - started) / 86400000) : 0;
  if (!count(`/app/open/${dayBand(Math.max(0, days))}`)) return false;
  writeItem(OPEN_SENT_KEY, today);
  return true;
}
