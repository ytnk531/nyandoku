import { traceHuman } from "./human.ts";
import { searchTime } from "./search-time.ts";
import type { Puzzle } from "./types.ts";

/**
 * Players who stop clearing without finishing a level are the ones who leave (Roohi et al.
 * 2020: churn tracks difficulty most for players who quit without a clear). When a player has
 * placed no new right cat for this long, the hint button offers itself. Bigger boards get more
 * room: a hard finding on an 11×11 board can take minutes on its own.
 */
export function stuckAfterMs(size: number): number {
  return (90 + 15 * size) * 1000;
}

/** The soonest the hint offers itself, even when the next cat is a plain one. */
export const NUDGE_FLOOR_MS = 60_000;
/** Extra wait per unit of the simulated search for the next cat (src/game/search-time.ts). */
export const NUDGE_MS_PER_SEARCH = 5_000;

/**
 * The simulated search (searchTime units) for the next cat from the right cats on the board, or
 * null when no cat follows without a trial. Wrong cats and × marks are left out: the hunt is
 * measured from what the player has truly found.
 */
export function huntToNextCat(puzzle: Puzzle, cats: readonly number[]): number | null {
  const from: Puzzle = { ...puzzle, givens: [...new Set([...puzzle.givens, ...cats.filter((cell) => isRight(puzzle, cell))])] };
  const trace = traceHuman(from, { trials: false });
  const end = trace.moves.findIndex((move) => move.cats.length > 0);
  if (end < 0) return null;
  return searchTime(from, { moves: trace.moves.slice(0, end + 1), solved: false, stuck: false });
}

/**
 * How long to wait without a new right cat before the hint offers itself, from how hard the next
 * cat is to find. A board whose next cat needs only a glance (a lone open cell) nudges after about
 * a minute; one whose next cat is a long hunt waits as long as stuckAfterMs allows for its size.
 */
export function nudgeAfterMs(puzzle: Puzzle, cats: readonly number[]): number {
  const cap = stuckAfterMs(puzzle.size);
  const search = huntToNextCat(puzzle, cats);
  if (search === null) return cap;
  return Math.min(cap, Math.round(NUDGE_FLOOR_MS + NUDGE_MS_PER_SEARCH * search));
}

function isRight(puzzle: Pick<Puzzle, "size" | "solution">, cell: number): boolean {
  return puzzle.solution[Math.floor(cell / puzzle.size)] === cell % puzzle.size;
}

/** Cats on the board that are where the solution has them. */
export function rightCatCount(puzzle: Pick<Puzzle, "size" | "solution">, cats: readonly number[]): number {
  return cats.filter((cell) => isRight(puzzle, cell)).length;
}
