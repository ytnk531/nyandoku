import type { HumanMove, HumanTrace } from "./human.ts";
import type { Puzzle } from "./types.ts";

/**
 * How much searching a person does, on one scale for every technique. Each move costs what
 * its technique takes to spot (counting more colors at once costs more), divided by the
 * square root of how many such moves were on the board at once: one hidden move is the
 * hardest to find. A move that carries on the same scan as the one before (the same technique,
 * with one fewer left) costs a quarter, since the player is already looking there. A bigger
 * board takes longer to scan, by (size / 8)^1.5.
 *
 * Old normal 6–10 felt hard in play: 12–16 attack and lock moves, often the only one
 * available, right after five 6×6 boards solved by singles alone. Their effort (4–6) sits far
 * above the introduction (under 1). Counting five colors costs twice counting three, so
 * the count-n puzzles, which the old score put at 67–69 together, now spread out.
 */
export function humanEffort(puzzle: Pick<Puzzle, "size">, trace: HumanTrace): number {
  return moveEfforts(puzzle, trace).reduce((sum, cost) => sum + cost, 0);
}

/** humanEffort move by move, in trace order; memo moves cost 0. */
export function moveEfforts(puzzle: Pick<Puzzle, "size">, trace: HumanTrace): number[] {
  const scale = sizeScale(puzzle.size);
  let prev: HumanMove | null = null;
  return trace.moves.map((move) => {
    if (move.technique === "memo") return 0;
    let cost = spotCost(move) / Math.sqrt(Math.max(1, move.options));
    if (prev && prev.technique === move.technique && move.options === prev.options - 1) cost *= SAME_SCAN;
    prev = move;
    return cost * scale;
  });
}

/** A bigger board takes longer to scan. */
export function sizeScale(size: number): number {
  return (size / 8) ** 1.5;
}

const SAME_SCAN = 0.25;

/** What one move takes to spot, before dividing by how many were on the board. */
export function spotCost(move: Pick<HumanMove, "technique" | "span">): number {
  switch (move.technique) {
    case "memo":
    case "single":
      return 0;
    case "lock":
      return 0.4;
    case "attack":
      return 1;
    case "count-2":
      return 3;
    case "count-n":
      return 3 + 2.5 * ((move.span ?? 3) - 2);
    case "short-trial":
      return 12;
    case "long-trial":
    case "nested-trial":
      return 20;
  }
}
