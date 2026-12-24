import { type Game, type Puzzle, solutionOf } from "../../src/ura/base.ts";
import { solve } from "../../src/ura/engine.ts";
import { openFrom } from "../../src/ura/place.ts";
import { NO } from "../../src/ura/rules.ts";

/** The most "suppose this" steps a hard board may need. Used by make.ts and checked in tests/ura.test.ts. */
export const MAX_PROBES = 6;
/** How many "suppose this" steps solving takes: 0 for none, null when deduction doesn't finish. */
export function effort(game: Game, p: Puzzle, allow: number): number | null {
  if (game.kind === "mine") return mineEffort(game, p, allow);
  const result = solve(game.model(p), allow);
  if (!result.ok) throw new Error(`${game.id}: the answer breaks its own rules`);
  return result.done ? result.probes : null;
}
/** Mines are solved as they are played: open what is surely safe, then look again. */
function mineEffort(game: Game, p: Puzzle, allow: number): number | null {
  const s = solutionOf(game, p);
  const state = s.map(() => -1);
  for (const cell of p.o!) for (const to of openFrom(p, cell)) state[to] = 0;
  let probes = 0;
  for (;;) {
    if (s.every((mine, cell) => mine === 1 || state[cell] === 0)) return probes;
    const known = game.model(p, state);
    const result = solve(known, 0);
    let safe = s.flatMap((_, cell) => (state[cell] !== 0 && result.d[cell] === NO ? [cell] : []));
    if (safe.length === 0) {
      const deeper = solve(known, allow - probes);
      probes += deeper.probes;
      safe = s.flatMap((_, cell) => (state[cell] !== 0 && deeper.d[cell] === NO ? [cell] : []));
      if (safe.length === 0) return null;
    }
    for (const cell of safe) for (const to of openFrom(p, cell)) state[to] = 0;
  }
}
