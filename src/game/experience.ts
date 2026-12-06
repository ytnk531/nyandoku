import { moveEfforts, sizeScale, spotCost } from "./effort.ts";
import { HUMAN_TIER, traceHuman, type HumanTechnique, type HumanTrace } from "./human.ts";
import type { Puzzle } from "./types.ts";

/**
 * にゃんどくの「ねこ心拍」: a simulated player's mood while solving, and the fun they remember.
 *
 * The human-order solver (human.ts) gives the moves a person makes; humanEffort gives what each
 * one takes to find. This model turns that into a feeling, move by move:
 *
 * - Strain builds with every bit of searching since the last cat.
 * - A cat releases the strain. The relief grows with the strain it ends (log, so a long hunt
 *   is not endlessly better), measured in units of the puzzle's own key technique, so an
 *   attack puzzle and a five-color count can be compared.
 * - Cats that come with no strain (a cascade) still please, but a long run of them gets dull.
 * - Strain past the player's patience turns into frustration and pulls the mood down.
 * - Mood carries over between moves and fades a little each move.
 *
 * What a person remembers of an experience is mostly its best moment and its end, not its
 * average or length (the peak-end rule). The remembered fun therefore weighs the peak mood and
 * the mood at the end, adds a little of the average, and subtracts the worst frustration.
 * See docs/evaluation.md, "ねこ心拍".
 */

export type MoodPoint = {
  /** Index in trace.moves. */
  move: number;
  /** Searching since the last cat, in key-technique units. */
  strain: number;
  /** Relief from a cat on this move (0 when no cat). */
  relief: number;
  /** Frustration added on this move. */
  frustration: number;
  mood: number;
};

export type Experience = {
  points: MoodPoint[];
  /** Highest mood. */
  peak: number;
  /** Mood over the last cats of the solve. */
  end: number;
  mean: number;
  /** Deepest frustration (≥ 0). */
  trough: number;
  /** Cats that ended at least one unit of strain: the "aha" moments. */
  ahas: number;
  /** Most strain before a cat, in key units. */
  longestHunt: number;
  /** Searching before the first placed cat, in key units. */
  hook: number;
  /** Remembered fun, 0–100. */
  fun: number;
};

/** Mood kept from one move to the next. */
const CARRY = 0.8;
/** Strain (in key units) a player bears before it turns into frustration. */
const PATIENCE = 4;
/** How hard frustration pulls the mood down, per key unit past patience. */
const FRUSTRATION = 1.2;
/** Cats in a strain-free run before they start to feel like chores. */
const FREE_RUN = 3;
const DULL = 0.85;
/** A cat after at least this much strain counts as an aha. */
const AHA = 0.5;

export function experienceOf(puzzle: Puzzle, trace: HumanTrace = traceHuman(puzzle)): Experience {
  const costs = moveEfforts(puzzle, trace);
  const unit = keyUnit(puzzle, trace);
  const points: MoodPoint[] = [];
  let strain = 0;
  let felt = 0;
  let mood = 0;
  let freeRun = 0;
  let ahas = 0;
  let longestHunt = 0;
  let hook = -1;
  let searched = 0;
  trace.moves.forEach((move, index) => {
    if (move.technique === "memo") return;
    strain += costs[index]! / unit;
    searched += costs[index]! / unit;
    let relief = 0;
    let frustration = 0;
    if (HUMAN_TIER[move.technique] >= 7) frustration += GUESS;
    const over = Math.max(0, strain - PATIENCE);
    if (over > felt) {
      frustration += FRUSTRATION * (over - felt);
      felt = over;
    }
    for (let cat = 0; cat < move.cats.length; cat += 1) {
      if (hook < 0) hook = searched;
      if (strain >= AHA) {
        relief += 1 + 2 * Math.log2(1 + strain);
        ahas += 1;
        freeRun = 0;
      } else {
        freeRun += 1;
        relief += DULL ** Math.max(0, freeRun - FREE_RUN);
      }
      longestHunt = Math.max(longestHunt, strain);
      strain = 0;
      felt = 0;
    }
    mood = mood * CARRY + relief - frustration;
    points.push({ move: index, strain, relief, frustration, mood });
  });
  const moods = points.map((point) => point.mood);
  const peak = Math.max(0, ...moods);
  const catPoints = points.filter((point) => point.relief > 0);
  const tail = catPoints.slice(-3).map((point) => point.mood);
  const end = tail.length > 0 ? tail.reduce((a, b) => a + b, 0) / tail.length : 0;
  const mean = moods.length > 0 ? moods.reduce((a, b) => a + b, 0) / moods.length : 0;
  const trough = Math.max(0, -Math.min(0, ...moods));
  const remembered = 0.45 * peak + 0.35 * end + 0.2 * mean - 0.5 * trough;
  const fun = Math.round(100 * clamp(remembered / FULL));
  return { points, peak, end, mean, trough, ahas, longestHunt, hook: Math.max(0, hook), fun };
}

/** Remembered mood that counts as full marks. */
const FULL = 7;
/** A trial placement is a guess, which players dislike whatever it costs. */
const GUESS = 2;

/**
 * What one find of the puzzle's key technique takes on this board, with no other move in
 * sight. Strain is measured in this unit, so each chapter is judged against its own technique.
 */
export function keyUnit(puzzle: Pick<Puzzle, "size">, trace: HumanTrace): number {
  let key: HumanTechnique | null = null;
  for (const move of trace.moves) {
    if (move.technique === "memo") continue;
    if (key === null || HUMAN_TIER[move.technique] > HUMAN_TIER[key]) key = move.technique;
  }
  const base = key === null || key === "single" ? 0 : spotCost({ technique: key, span: 3 });
  return Math.max(0.4, base) * sizeScale(puzzle.size);
}

function clamp(value: number): number {
  return Math.max(0, Math.min(1, value));
}
