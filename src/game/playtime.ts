import type { Chapter } from "./chapters.ts";
import { humanEffort } from "./human-score.ts";
import type { HumanTrace } from "./human.ts";
import type { Puzzle } from "./types.ts";

/**
 * The product KPI is total play time: how many levels players clear times how long each
 * takes. There is no server telemetry, so this module predicts both from the puzzles alone
 * and is refit to exported play logs when playtests come in (scripts/kpi-report.ts,
 * docs/kpi.md).
 *
 * Every constant here is an assumption, written down so a playtest can prove it wrong.
 */

/** Seconds per placed cat, including the look before the tap. */
const SEC_PER_CAT = 3;
/** Seconds of × taps a player adds by hand per cell (auto-× covers the cells around cats). */
const SEC_PER_CELL = 0.25;
/** Seconds per deduction step, even an easy one (reading the board, deciding). */
const SEC_PER_MOVE = 2;
/** Seconds per unit of humanEffort: the hunt for a move that is hard to see. */
export const SEC_PER_EFFORT = 25;

/** Predicted median first-clear time, in seconds, for a typical player. */
export function predictSeconds(puzzle: Pick<Puzzle, "size" | "givens">, trace: HumanTrace): number {
  const moves = trace.moves.filter((move) => move.technique !== "memo").length;
  const cats = puzzle.size - puzzle.givens.length;
  return cats * SEC_PER_CAT + puzzle.size * puzzle.size * SEC_PER_CELL + moves * SEC_PER_MOVE + humanEffort(puzzle, trace) * SEC_PER_EFFORT;
}

/** Target first-clear time per chapter, in seconds: the band a typical player should land in. */
export const TIME_BAND: Record<Chapter, [number, number]> = {
  intro: [45, 180],
  attack: [120, 420],
  pair: [240, 720],
  group: [420, 1200],
  extra: [240, 720],
};

export type LevelRow = { id: string; chapter: Chapter; seconds: number; effort: number; size: number };

export type Flag = { step: number; id: string; kind: "spike" | "no-rest" | "band-low" | "band-high"; detail: string };

/** A level more than this many times the mean of the three before it is a spike. */
export const SPIKE_RATIO = 1.8;
/** Inside a chapter, a run longer than this with no easier level is pressure with no rest. */
export const MAX_RUN_WITHOUT_REST = 7;
/** A rest level is at least this much quicker than the level before it. */
export const REST_DROP = 0.85;

/** Where the ladder risks losing players: spikes, long climbs with no rest, times outside the band. */
export function ladderFlags(rows: readonly LevelRow[]): Flag[] {
  const flags: Flag[] = [];
  let run = 0;
  rows.forEach((row, index) => {
    const step = index + 1;
    const prev = rows.slice(Math.max(0, index - 3), index);
    const sameChapter = prev.length > 0 && prev[prev.length - 1]!.chapter === row.chapter;
    if (prev.length > 0) {
      const mean = prev.reduce((sum, p) => sum + p.seconds, 0) / prev.length;
      if (row.seconds > mean * SPIKE_RATIO) flags.push({ step, id: row.id, kind: "spike", detail: `${fmt(row.seconds)} vs ${fmt(mean)} before` });
    }
    const last = rows[index - 1];
    if (!sameChapter || !last || row.seconds <= last.seconds * REST_DROP) run = 0;
    else run += 1;
    if (run === MAX_RUN_WITHOUT_REST + 1) flags.push({ step, id: row.id, kind: "no-rest", detail: `${run} levels in a row with no easier one` });
    const [low, high] = TIME_BAND[row.chapter];
    if (row.seconds < low) flags.push({ step, id: row.id, kind: "band-low", detail: `${fmt(row.seconds)} < ${fmt(low)}` });
    if (row.seconds > high) flags.push({ step, id: row.id, kind: "band-high", detail: `${fmt(row.seconds)} > ${fmt(high)}` });
  });
  return flags;
}

export function fmt(seconds: number): string {
  const s = Math.round(seconds);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m${String(s % 60).padStart(2, "0")}s`;
}

/**
 * A simulated population, after Roohi et al. 2020 (arXiv:2008.12937): players differ in speed
 * and patience, grow with what they clear, and leave from frustration (a level far past their
 * skill or their patience), boredom (far below their skill) or ordinary life (a small base
 * rate per level). The output is a survival curve and the expected minutes per new player.
 */
/** Levels of one technique before novelty starts to wear off, and the added quit chance per level after. */
export const MONOTONY_GRACE = 15;
export const MONOTONY = 0.0008;

export type SimOptions = {
  players?: number;
  seed?: number;
  /** Chance of leaving for reasons the game does not control, per level of about 5 minutes (half fixed, half by time). */
  baseQuit?: number;
  /** Game over wipes the board (true, the old rule) or keeps it (false). */
  wipeOnGameOver?: boolean;
};

export type SimResult = {
  /** Fraction of players who reach each level (index 0 = level 1 = 1.0). */
  reach: number[];
  /** Fraction who clear each level. */
  clear: number[];
  /** Expected minutes of play per new player. */
  minutesPerPlayer: number;
  /** Minutes per player spent on each level, cleared or not. */
  minutesByLevel: number[];
  /** Why players left, as fractions of all players. */
  quitBy: { frustration: number; boredom: number; base: number; finished: number };
};

export function simulate(rows: readonly LevelRow[], options: SimOptions = {}): SimResult {
  const players = options.players ?? 4000;
  const baseQuit = options.baseQuit ?? 0.012;
  const wipe = options.wipeOnGameOver ?? true;
  const rand = mulberry(options.seed ?? 1);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  const reach = rows.map(() => 0);
  const clear = rows.map(() => 0);
  const minutes = rows.map(() => 0);
  const quitBy = { frustration: 0, boredom: 0, base: 0, finished: 0 };

  for (let p = 0; p < players; p += 1) {
    // Speed: a time multiplier, lognormal around 1 (half the players take 0.7x to 1.4x).
    const speed = Math.exp(0.5 * gauss());
    // Patience: minutes on one level before a stuck player gives up, lognormal around 15.
    const patience = 15 * Math.exp(0.6 * gauss());
    // Skill: the effort a player is comfortable with. Grows toward what they clear.
    let skill = 1;
    let sinceNew = 0;
    let left = false;
    for (let i = 0; i < rows.length && !left; i += 1) {
      const row = rows[i]!;
      reach[i]! += 1;
      const ratio = (row.effort + 1) / (skill + 1);
      // Above the comfort zone each level takes longer than the model's typical player.
      const stretch = Math.max(1, ratio / 1.5) ** 0.7;
      const take = (row.seconds / 60) * speed * stretch * Math.exp(0.35 * gauss());
      // Game over: 3 wrong cats. More likely the further past comfort. Wiping the board makes
      // the player pay the time again, and the loss itself pushes them out.
      const overChance = Math.min(0.6, (0.05 + 0.1 * Math.max(0, ratio - 1)) * Math.sqrt(take / 5));
      let spent = take;
      let frustration = Math.max(0, ratio - 2.2) * 0.05;
      if (rand() < overChance) {
        if (wipe) {
          spent += take * (0.4 + 0.5 * rand());
          frustration += 0.08 + 0.12 * Math.min(1, take / 10);
        } else {
          spent += take * 0.05;
          frustration += 0.02;
        }
      }
      if (spent > patience) frustration += Math.min(0.7, 0.25 * (spent / patience - 1) + 0.15);
      // Boredom: far below skill, or the same technique for too long (novelty wears off).
      sinceNew = i > 0 && rows[i - 1]!.chapter === row.chapter ? sinceNew + 1 : 0;
      const boredom = (ratio < 0.5 && i > 4 ? 0.04 * (0.5 - ratio) * 2 : 0) + Math.min(0.03, MONOTONY * Math.max(0, sinceNew - MONOTONY_GRACE));
      const r = rand();
      if (r < frustration) {
        minutes[i]! += Math.min(spent, patience);
        quitBy.frustration += 1;
        left = true;
        break;
      }
      minutes[i]! += spent;
      clear[i]! += 1;
      skill += (Math.max(skill, row.effort) - skill) * 0.35;
      if (r < frustration + boredom) {
        quitBy.boredom += 1;
        left = true;
      } else if (r < frustration + boredom + baseQuit * (0.5 + spent / 10)) {
        quitBy.base += 1;
        left = true;
      }
    }
    if (!left) quitBy.finished += 1;
  }
  const per = (n: number) => n / players;
  return {
    reach: reach.map(per),
    clear: clear.map(per),
    minutesByLevel: minutes.map(per),
    minutesPerPlayer: minutes.reduce((a, b) => a + b, 0) / players,
    quitBy: { frustration: per(quitBy.frustration), boredom: per(quitBy.boredom), base: per(quitBy.base), finished: per(quitBy.finished) },
  };
}

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
