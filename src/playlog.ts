import { STORAGE_PREFIX } from "./env.ts";
import { hasStorage, readItem, removeItem, writeItem } from "./local-store.ts";
import type { Puzzle } from "./game/types.ts";
import { CATALOG } from "./game/catalog.ts";
import { isDailyId } from "./game/daily.ts";
import { boardKey } from "./game/board-key.ts";
import { count, levelPath, type LevelEvent } from "./stats.ts";

/**
 * A local record of how each puzzle was played: every tap, undo, hint and
 * lost life with its time. It never leaves the device by itself. Settings can
 * export it as a file for playtests. See docs/playlog.md.
 */

export const PLAYLOG_KEY = `${STORAGE_PREFIX}-playlog-v1`;
/** Oldest attempts are dropped beyond this many. */
export const MAX_ATTEMPTS = 400;

/**
 * o open or come back · c cat · x mark · e empty · l lost a life (cell) ·
 * u undo · y redo · h hint (cell) · w clear · g game over · r reset · a rating
 */
export type PlayCode = "o" | "c" | "x" | "e" | "l" | "u" | "y" | "h" | "w" | "g" | "k" | "n" | "r" | "a";

/** [ms since the attempt started, code, cell or rating] */
export type PlayEvent = [number, PlayCode] | [number, PlayCode, number | string];

export type Attempt = {
  puzzleId: string;
  stableId: string;
  difficulty: Puzzle["difficulty"];
  level: number;
  size: number;
  startedAt: string;
  /** Epoch ms of startedAt, so events stay small. */
  t0: number;
  events: PlayEvent[];
  outcome?: "clear" | "over" | "reset";
  /** The game's own timer at the clear, which skips time away from the page. */
  clearMs?: number;
};

export type PlayLog = { schema: 1; attempts: Attempt[] };

export type PuzzleRef = Pick<Puzzle, "id" | "difficulty" | "level" | "size"> & { stableId: string };

export function emptyLog(): PlayLog {
  return { schema: 1, attempts: [] };
}

export function parseLog(raw: string | null): PlayLog {
  if (!raw) return emptyLog();
  try {
    const value = JSON.parse(raw) as Partial<PlayLog>;
    if (value && value.schema === 1 && Array.isArray(value.attempts)) return { schema: 1, attempts: value.attempts };
  } catch {
    // A broken log starts over. The save file is separate and untouched.
  }
  return emptyLog();
}

/** The open attempt for this puzzle: the newest one with no outcome. */
function openAttempt(log: PlayLog, puzzleId: string): Attempt | undefined {
  for (let i = log.attempts.length - 1; i >= 0; i -= 1) {
    const attempt = log.attempts[i]!;
    if (attempt.puzzleId !== puzzleId) continue;
    return attempt.outcome ? undefined : attempt;
  }
  return undefined;
}

function startAttempt(log: PlayLog, puzzle: PuzzleRef, now: number): Attempt {
  const attempt: Attempt = {
    puzzleId: puzzle.id,
    stableId: puzzle.stableId,
    difficulty: puzzle.difficulty,
    level: puzzle.level,
    size: puzzle.size,
    startedAt: new Date(now).toISOString(),
    t0: now,
    events: [],
  };
  log.attempts.push(attempt);
  if (log.attempts.length > MAX_ATTEMPTS) log.attempts.splice(0, log.attempts.length - MAX_ATTEMPTS);
  return attempt;
}

/** Adds one event, opening an attempt when none is open. Mutates and returns the log. */
export function addEvent(log: PlayLog, puzzle: PuzzleRef, code: PlayCode, now: number, detail?: number | string, clearMs?: number): PlayLog {
  if (code === "a") {
    // A rating may come after the attempt closed, or from the level list.
    const last = [...log.attempts].reverse().find((attempt) => attempt.puzzleId === puzzle.id);
    const target = last ?? startAttempt(log, puzzle, now);
    target.events.push(eventOf(now - target.t0, code, detail));
    return log;
  }
  const attempt = openAttempt(log, puzzle.id) ?? startAttempt(log, puzzle, now);
  attempt.events.push(eventOf(now - attempt.t0, code, detail));
  if (code === "w") {
    attempt.outcome = "clear";
    if (clearMs !== undefined) attempt.clearMs = Math.round(clearMs);
  } else if (code === "g") {
    attempt.outcome = "over";
  } else if (code === "r") {
    attempt.outcome = "reset";
  }
  return log;
}

function eventOf(ms: number, code: PlayCode, detail?: number | string): PlayEvent {
  const at = Math.max(0, Math.round(ms));
  return detail === undefined ? [at, code] : [at, code, detail];
}

export function exportLog(log: PlayLog, now = new Date()): string {
  return JSON.stringify({ app: "nyandoku-playlog", schema: 1, exportedAt: now.toISOString(), attempts: log.attempts });
}

// Browser side: one copy in memory, written to localStorage a moment later.

let cache: PlayLog | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

function current(): PlayLog {
  if (cache) return cache;
  cache = parseLog(readItem(PLAYLOG_KEY));
  if (typeof window !== "undefined") {
    window.addEventListener("pagehide", flushPlayLog);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flushPlayLog();
    });
  }
  return cache;
}

export function flushPlayLog(): void {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (!cache) return;
  if (writeItem(PLAYLOG_KEY, JSON.stringify(cache)) || !hasStorage()) return;
  // Storage is full: drop the older half and try once more. If that fails
  // too, the log stays in memory and the game keeps working.
  cache.attempts.splice(0, Math.ceil(cache.attempts.length / 2));
  writeItem(PLAYLOG_KEY, JSON.stringify(cache));
}

/**
 * Makes room for the save file when storage is full. The play log is only
 * for playtests, so it gives up its older half first, then everything.
 */
export function shrinkPlayLog(): void {
  const log = current();
  if (log.attempts.length > 1) {
    log.attempts.splice(0, Math.ceil(log.attempts.length / 2));
    if (writeItem(PLAYLOG_KEY, JSON.stringify(log))) return;
  }
  log.attempts.splice(0, log.attempts.length);
  removeItem(PLAYLOG_KEY);
}

export function logPlay(puzzle: PuzzleRef, code: PlayCode, detail?: number | string, clearMs?: number): void {
  const log = current();
  const fresh = code !== "a" && !openAttempt(log, puzzle.id);
  addEvent(log, puzzle, code, Date.now(), detail, clearMs);
  countPlay(puzzle.id, fresh, code, clearMs, detail);
  if (timer) clearTimeout(timer);
  timer = setTimeout(flushPlayLog, code === "w" || code === "g" ? 0 : 1000);
}

export function playLogJson(): string {
  return exportLog(current());
}

export function playLogCount(): number {
  return current().attempts.length;
}

const COUNTED: Partial<Record<PlayCode, LevelEvent>> = { w: "clear", g: "over", h: "hint" };

/** The opt-in anonymous counts (src/stats.ts): ladder levels and today's puzzle only. */
function countPlay(puzzleId: string, fresh: boolean, code: PlayCode, clearMs?: number, detail?: number | string): void {
  const meta = isDailyId(puzzleId) ? undefined : CATALOG.find((item) => item.id === puzzleId);
  const step = isDailyId(puzzleId) ? "daily" : meta?.step;
  if (!step) return;
  const key = meta ? boardKey(meta.hash) : undefined;
  if (fresh) count(levelPath(step, "start", undefined, key));
  const event = COUNTED[code];
  if (event) count(levelPath(step, event, event === "clear" ? clearMs : undefined, key));
  if (event === "clear" && typeof detail === "number" && step !== "daily") count(levelPath(step, "stall", detail, key));
  if (code === "a" && step !== "daily" && (detail === "good" || detail === "ok" || detail === "bad")) count(levelPath(step, "rate", undefined, key, detail));
}
