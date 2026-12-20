import { traceHuman, wrongGuesses, type HumanTrace } from "./human.ts";
import { stableSearchTime } from "./search-time.ts";
import type { Puzzle } from "./types.ts";

/**
 * How long real players take on a board, and how likely it is to become a long one.
 *
 * Fitted on the opt-in counts of 2026-12-01〜20 (docs/long-play.md): 303 boards, Android clears
 * left out (their timers run on in the background). Per board the median clear-time band, in
 * minutes, against
 *
 *   ln(minutes) = A + B·ln(searchTime + 1) + C·guessTrap,  residual sd SD
 *
 * searchTime (search-time.ts) explains most of it (rank 0.61 inside the ladder). guessTrap is
 * the share of wrong cats that singles and line locks do not refute (Pelánek's refutation score):
 * a board where a wrong guess does not break quickly leads a guessing player on. It lifted the
 * fit a little (leave-one-out error 0.807 → 0.798) and is high on the one board three players
 * all took 30〜40 minutes on (level 33, normal-41: 91st percentile, search time at the median).
 * Both are hypotheses with thin data: about 2 players per board. Refit when more counts arrive.
 */
const A = -3.73;
const B = 0.837;
const C = 1.73;
const SD = 0.79;
/** A clear this long or longer counts as a long play. */
export const LONG_MINUTES = 5;

export type LongPlay = {
  search: number;
  guessTrap: number;
  /** Predicted median clear time of a player who finishes, in minutes. */
  minutes: number;
  /** Chance that one clear takes LONG_MINUTES or more. */
  pLong: number;
};

export function guessTrap(puzzle: Puzzle, trace: HumanTrace = traceHuman(puzzle, { trials: false })): number {
  const guesses = wrongGuesses(puzzle, trace);
  return guesses.wrong === 0 ? 0 : guesses.slow / guesses.wrong;
}

export function longPlay(puzzle: Puzzle, trace: HumanTrace = traceHuman(puzzle, { trials: false }), search = stableSearchTime(puzzle, trace)): LongPlay {
  const trap = guessTrap(puzzle, trace);
  const mu = A + B * Math.log(search + 1) + C * trap;
  return { search, guessTrap: trap, minutes: Math.exp(mu), pLong: 1 - normalCdf((Math.log(LONG_MINUTES) - mu) / SD) };
}

/** Standard normal CDF (Abramowitz–Stegun 7.1.26, error < 1.5e-7). */
export function normalCdf(z: number): number {
  const t = 1 / (1 + 0.3275911 * (Math.abs(z) / Math.SQRT2));
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - poly * Math.exp(-(z * z) / 2);
  return z >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
}
