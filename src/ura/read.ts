import type { Game, Puzzle, Tone, Tones } from "./base.ts";
import { type Con, type Model, single } from "./engine.ts";

/** What the rules say about the board as it stands, for showing it: never the answer itself. */
export type Reading = {
  /** The board with ruled-out blanks counted as "no". */
  full: number[];
  /** Blanks that can only be "no" now: they get a faint ×. */
  ruled: Set<number>;
  tone: Tones;
  /** Cells that break a rule with what is already on the board. */
  bad: Set<number>;
  /** A broken rule no cell can be blamed for, as a sentence. */
  flaw: string;
  /** Lines, areas and clues that are finished, by a stable key: the cells of each. */
  met: Map<string, number[]>;
};

/** Games in which a blank left at the end means "no". In the others every cell gets a value. */
export const blankIsNo = (game: Game) => game.kind === "place" || game.kind === "pen" || game.kind === "edge" || game.kind === "bridge";
/** The rules worth watching. `model` is the solver's own; only mines need a new one per move. */
export const watched = (game: Game, p: Puzzle, model: Model): Con[] => (game.watch?.(p) ?? model.cons).filter((con) => !con.quiet);

const NO_TONE: Tones = () => "";
export const plain = (state: readonly number[]): Reading => ({ full: [...state], ruled: new Set(), tone: NO_TONE, bad: new Set(), flaw: "", met: new Map() });

export function readBoard(game: Game, p: Puzzle, state: readonly number[], locked: readonly boolean[], model: Model, cons: Con[]): Reading {
  const lax = blankIsNo(game) || game.kind === "mine";
  const d = [...model.d];
  // A mine that went off is as sure as a flag.
  for (const [cell, value] of state.entries()) if (value >= 0) d[cell] = game.kind === "mine" && value === 2 ? 2 : 1 << value;
  const out: Reading = { full: [...state], ruled: new Set(), tone: NO_TONE, bad: new Set(game.flaws?.(p, state)), flaw: "", met: new Map() };
  const tones = new Map<string, Tone>();
  const blank = (cell: number) => (state[cell] ?? -1) < 0;

  for (const [index, con] of cons.entries()) {
    const before = con.v.map((cell) => d[cell]!);
    const restore = () => {
      for (const [at, cell] of con.v.entries()) d[cell] = before[at]!;
    };
    const ok = con.f(d);
    const after = con.v.map((cell) => d[cell]!);
    restore();
    if (!ok) {
      if (con.clue) tones.set(con.clue, "bad");
      if (con.flaw) out.flaw ||= con.flaw;
      const filled = con.v.filter((cell) => cell < state.length && !blank(cell));
      const twice = con.unique ? filled.filter((cell) => filled.some((other) => other !== cell && state[other] === state[cell])) : [];
      if (twice.length) for (const cell of twice) out.bad.add(cell);
      else if (!con.clue && !con.flaw) for (const cell of filled) if (state[cell]! > 0 || game.kind === "cycle") out.bad.add(cell);
      continue;
    }
    // Finished: right as it is, with every blank taken as "no" where the game allows that.
    if (!lax && con.v.some(blank)) continue;
    let met = true;
    if (lax) {
      for (const cell of con.v) if (blank(cell) && d[cell]! & 1) d[cell] = 1;
      met = con.v.every((cell) => single(d[cell]!)) && con.f(d);
      restore();
    }
    // ABC: an outside letter is settled only once the cells before it are.
    if (!met || (con.clue?.startsWith("v") && con.v.some(blank))) continue;
    if (con.clue) tones.set(con.clue, "met");
    if (con.clue || con.goal) out.met.set(con.clue ?? `#${index}`, con.v);
    if (con.sweep) for (const [at, cell] of con.v.entries()) if (cell < state.length && blank(cell) && after[at] === 1) out.ruled.add(cell);
  }
  // Cells that never could hold anything, such as grass far from any tree.
  if (blankIsNo(game) && !game.watch) for (const cell of state.keys()) if (blank(cell) && !locked[cell] && model.d[cell] === 1) out.ruled.add(cell);
  for (const cell of out.ruled) out.full[cell] = 0;
  out.tone = (clue) => tones.get(clue) ?? "";
  return out;
}
