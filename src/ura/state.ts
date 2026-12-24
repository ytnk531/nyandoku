import { flags, type Game, mid, type Puzzle, solutionOf, U } from "./base.ts";
import { bridges, edgesOf } from "./lines.ts";
import { openFrom } from "./place.ts";

/** Cells the player can't change: givens, walls, trees, numbered islands. */
export function lockedCells(game: Game, p: Puzzle, length: number): boolean[] {
  if (game.id === "tashizan") return [...p.b!].map((char, cell) => char === "#" || p.g?.[cell] === "1");
  if (game.id === "akari") return [...p.b!].map((char) => char !== ".");
  if (game.id === "tento") return flags(p.b, length);
  if (game.id === "shima") return [...p.c!].map((char) => char !== "0");
  return flags(p.g, length);
}
export function startState(game: Game, p: Puzzle): number[] {
  const solution = solutionOf(game, p);
  const locked = lockedCells(game, p, solution.length);
  const state = solution.map((value, cell) => (locked[cell] ? value : -1));
  if (game.kind === "mine") for (const cell of p.o!) for (const to of openFrom(p, cell)) state[to] = 0;
  return state;
}
/** Blank cells count as "no" (unpainted, no line). Mines: every safe cell has to be open. */
export function isSolved(game: Game, solution: readonly number[], state: readonly number[]): boolean {
  if (game.kind === "mine") return solution.every((value, cell) => value === 1 || state[cell] === 0);
  const blank = game.kind === "cycle" || game.kind === "edge" || game.kind === "bridge" || game.id === "abc" ? 0 : -1;
  // しろくろ asks for a stone in every cell.
  return solution.every((value, cell) => (state[cell]! < 0 && game.id !== "shirokuro" ? blank : state[cell]) === value);
}
/** Where each thing the player can change sits, in board units. */
export function centers(game: Game, p: Puzzle): [number, number][] {
  if (game.kind === "edge") return edgesOf(p.w, p.h).map(([a, b]) => [(((a % (p.w + 1)) + (b % (p.w + 1))) * U) / 2, ((Math.floor(a / (p.w + 1)) + Math.floor(b / (p.w + 1))) * U) / 2]);
  if (game.kind === "bridge") {
    return bridges(p).ends.map(([a, b]) => {
      const [ax, ay] = mid(p.o![a]!, p.w);
      const [bx, by] = mid(p.o![b]!, p.w);
      return [(ax + bx) / 2, (ay + by) / 2];
    });
  }
  return [...p.s].map((_, cell) => mid(cell, p.w));
}
