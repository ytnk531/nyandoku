import { ORIENTATION_COUNT, orientPuzzle } from "./canonical.ts";
import { scanSpots, traceHuman, type HumanTrace, type ScanSpots } from "./human.ts";
import type { Puzzle } from "./types.ts";

/**
 * Simulated search time: how long a person scanning the board would take to find each move.
 *
 * A person tries techniques from the cheapest up. For each one they look at its places one by
 * one (ScanSpots), at a cost per place. When the technique has k moves on the board they find
 * one after (places / (k + 1)) looks on average; when it has none they look through a share of
 * the places (absent) before giving up and trying the next technique. Right after a cat they
 * start a fresh hunt; after an × they only recheck the cells around it for cheaper moves (local).
 *
 * Board size is not a separate factor: a bigger board has more places to look at.
 */
export function searchTime(puzzle: Puzzle, trace: HumanTrace, params: SearchParams = DEFAULT_PARAMS): number {
  return moveSearchTimes(puzzle, trace, params).reduce((sum, time) => sum + time, 0);
}

/**
 * searchTime averaged over the puzzle's 8 turns and mirrors. A person's time does not depend on
 * which way the board faces, but the solver's path does: when several moves of the same
 * technique are on the board it takes the first one it meets, and the rest of the path follows.
 * One orientation alone moved a puzzle's rank inside its chapter by up to 0.3 in rank
 * correlation (3色以上の章 0.69); the mean is the same for every orientation by construction.
 * `trace` is this orientation's path, reused; the others are traced again with trials only if
 * this one needed them.
 */
export function stableSearchTime(puzzle: Puzzle, trace: HumanTrace, params: SearchParams = DEFAULT_PARAMS, views: readonly OrientedView[] = orientedViews(puzzle, trace)): number {
  return views.reduce((sum, view) => sum + searchTime(view.puzzle, view.trace, params), 0) / views.length;
}

export type OrientedView = { puzzle: Puzzle; trace: HumanTrace };

/** The puzzle in each of its 8 orientations with the solver's path there; `trace` is reused for the first. Unsolved paths are left out. */
export function orientedViews(puzzle: Puzzle, trace: HumanTrace): OrientedView[] {
  const trials = trace.moves.some((move) => move.technique.endsWith("trial"));
  const views: OrientedView[] = [{ puzzle, trace }];
  for (let kind = 1; kind < ORIENTATION_COUNT; kind += 1) {
    const turned = orientPuzzle(puzzle, kind);
    const path = traceHuman(turned, { trials });
    if (path.solved) views.push({ puzzle: turned, trace: path });
  }
  return views;
}

/**
 * searchTime of each hunt: the moves from one cat (or the start) up to and including the next
 * move that places a cat. Moves after the last cat are left out. The largest is the hardest hunt,
 * the longest a player goes without a new cat; the anonymous counts send the real one with each
 * clear (src/stats.ts "stall").
 */
export function huntSearchTimes(puzzle: Puzzle, trace: HumanTrace, params: SearchParams = DEFAULT_PARAMS): number[] {
  const times = moveSearchTimes(puzzle, trace, params);
  const hunts: number[] = [];
  let sum = 0;
  trace.moves.forEach((move, index) => {
    sum += times[index] ?? 0;
    if (move.cats.length > 0) {
      hunts.push(sum);
      sum = 0;
    }
  });
  return hunts;
}

/** searchTime move by move, in trace order; memo moves take 0. */
export function moveSearchTimes(puzzle: Puzzle, trace: HumanTrace, params: SearchParams = DEFAULT_PARAMS): number[] {
  const spots = scanSpots(puzzle, trace);
  let at = 0;
  let fresh = true;
  return trace.moves.map((move) => {
    if (move.technique === "memo") return 0;
    const places = spots[at]!;
    at += 1;
    const time = stepTime(move.technique, move.span, move.options, places, fresh, params);
    fresh = move.cats.length > 0;
    return time;
  });
}

/**
 * Look: cost of looking at one place, per technique; counting k colors at once is harder the
 * larger k is. Absent: share of a technique's places a person looks through before deciding it
 * has nothing. Local: after an ×, the cheaper techniques are only rechecked near it, at this
 * share. Trial: picking a cell and following it to a contradiction, per open cell.
 */
export type SearchParams = {
  look: { single: number; lock: number; attack: number; count: (k: number) => number };
  absent: number;
  local: number;
  trial: { short: number; long: number };
};

export const DEFAULT_PARAMS: SearchParams = {
  look: { single: 0.25, lock: 0.4, attack: 1, count: (k) => 1.2 * (k - 1) },
  absent: 0.6,
  local: 0.2,
  trial: { short: 3, long: 5 },
};

type Pass = { name: string; places: number; look: number };

function passes(places: ScanSpots, params: SearchParams): Pass[] {
  const look = params.look;
  const out: Pass[] = [
    { name: "single", places: places.single, look: look.single },
    { name: "lock", places: places.lock, look: look.lock },
    { name: "attack", places: places.attack, look: look.attack },
  ];
  for (let k = 2; k < places.count.length; k += 1) out.push({ name: `count-${k}`, places: places.count[k]!, look: look.count(k) });
  out.push({ name: "short-trial", places: places.attack, look: params.trial.short });
  out.push({ name: "long-trial", places: places.attack, look: params.trial.long });
  return out;
}

function passOf(technique: string, span: number | undefined): string {
  if (technique === "count-2") return "count-2";
  if (technique === "count-n") return `count-${span ?? 3}`;
  if (technique === "nested-trial") return "long-trial";
  return technique;
}

function stepTime(technique: string, span: number | undefined, options: number, places: ScanSpots, fresh: boolean, params: SearchParams): number {
  const target = passOf(technique, span);
  let time = 0;
  for (const pass of passes(places, params)) {
    if (pass.name === target) return time + (pass.look * Math.max(1, pass.places)) / (Math.max(1, options) + 1);
    time += params.absent * pass.look * pass.places * (fresh ? 1 : params.local);
  }
  return time;
}
