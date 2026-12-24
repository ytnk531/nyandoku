/**
 * The solver behind every game in ねこの裏口 (/ura.html). A puzzle is a list of cells (or edges),
 * each with the set of values it may still take as a bitmask, and constraints that strike values
 * out. The same code finds hints in the browser and proves, when the packs are made
 * (scripts/ura/make.ts), that a board has one answer reachable without guessing: every step only
 * removes values that cannot be right, so reaching a full board this way rules out a second answer.
 */
export type Dom = number[];

export type Con = {
  /** The cells it looks at and may narrow. */
  v: number[];
  /** The rule it stands for, as the hint says it: one whole sentence. */
  why: string;
  /** Narrows d in place; false when no answer is left. */
  f: (d: Dom) => boolean;
  // How the board shows it while playing (read.ts). The solver looks at none of these.
  /** The printed clue it belongs to, which turns grey when met and red when broken. */
  clue?: string;
  /** Once met, its blank cells can only be "no": they get a faint × by themselves. */
  sweep?: boolean;
  /** Finishing it is worth a small cheer. */
  goal?: boolean;
  /** Repeats among these cells are the mistake, so only the repeats turn red. */
  unique?: boolean;
  /** Said when it is broken, for rules that no single cell can be blamed for. */
  flaw?: string;
  /** Not shown at all: a shortcut for the solver, or another entry already shows it. */
  quiet?: boolean;
};
export const tag = (con: Con, how: Pick<Con, "clue" | "sweep" | "goal" | "unique" | "flaw" | "quiet">): Con => Object.assign(con, how);

export type Model = {
  d: Dom;
  cons: Con[];
  /** The first `n` entries are what the player fills in; later ones are helpers. */
  n: number;
};

export const single = (mask: number) => mask !== 0 && (mask & (mask - 1)) === 0;
export const bitIndex = (mask: number) => 31 - Math.clz32(mask);
export function bits(mask: number): number[] {
  const out: number[] = [];
  for (let rest = mask; rest; rest &= rest - 1) out.push(bitIndex(rest & -rest));
  return out;
}
export function popcount(mask: number): number {
  let count = 0;
  for (let rest = mask; rest; rest &= rest - 1) count += 1;
  return count;
}

const watchers = new WeakMap<Model, number[][]>();
function watchersOf(model: Model): number[][] {
  let lists = watchers.get(model);
  if (!lists) {
    lists = model.d.map(() => []);
    for (const [index, con] of model.cons.entries()) for (const cell of new Set(con.v)) lists[cell]!.push(index);
    watchers.set(model, lists);
  }
  return lists;
}

/**
 * Applies the constraints until nothing changes. `from` limits the start to constraints touching
 * one cell. `steps` caps how many constraints may narrow something: a trial that needs a longer
 * chain than that is not one a person would see, so it counts as "no contradiction found".
 */
export function propagate(model: Model, d: Dom, from?: number, steps = Number.POSITIVE_INFINITY): boolean {
  const watch = watchersOf(model);
  let queue = from === undefined ? model.cons.map((_, index) => index) : [...watch[from]!];
  const queued = new Uint8Array(model.cons.length);
  for (const index of queue) queued[index] = 1;
  let left = steps;
  while (queue.length > 0) {
    const next: number[] = [];
    for (const index of queue) {
      queued[index] = 0;
      const con = model.cons[index]!;
      const before = con.v.map((cell) => d[cell]!);
      if (!con.f(d)) return false;
      let changed = false;
      for (const [at, cell] of con.v.entries()) {
        if (d[cell] === before[at]) continue;
        if (d[cell] === 0) return false;
        changed = true;
        for (const other of watch[cell]!) {
          if (queued[other]) continue;
          queued[other] = 1;
          next.push(other);
        }
      }
      if (changed && --left <= 0) return true;
    }
    queue = next;
  }
  return true;
}

export type Solved = { ok: boolean; done: boolean; d: Dom; probes: number };

/** How many narrowing steps a "suppose this" may take before it must hit a contradiction. */
export const PROBE_STEPS = 14;

const isDone = (model: Model, d: Dom) => {
  for (let cell = 0; cell < model.n; cell += 1) if (!single(d[cell]!)) return false;
  return true;
};

/** Solves by deduction only: the constraints, then (up to maxProbes) one-step suppositions. */
export function solve(model: Model, maxProbes = 0, start: Dom = model.d): Solved {
  const d = [...start];
  let probes = 0;
  if (!propagate(model, d)) return { ok: false, done: false, d, probes };
  search: while (!isDone(model, d) && probes < maxProbes) {
    for (let cell = 0; cell < model.n; cell += 1) {
      if (single(d[cell]!)) continue;
      for (const value of bits(d[cell]!)) {
        const trial = [...d];
        trial[cell] = 1 << value;
        if (propagate(model, trial, cell, PROBE_STEPS)) continue;
        d[cell]! &= ~(1 << value);
        probes += 1;
        if (!d[cell] || !propagate(model, d, cell)) return { ok: false, done: false, d, probes };
        continue search;
      }
    }
    break;
  }
  return { ok: true, done: isDone(model, d), d, probes };
}

/** Up to `limit` full answers by plain backtracking. For making boards and for tests. */
export function answers(model: Model, limit: number, random: () => number = () => 0, budget = { nodes: 20_000 }): Dom[] {
  const found: Dom[] = [];
  const walk = (d: Dom) => {
    if (found.length >= limit || budget.nodes-- <= 0) return;
    let pick = -1;
    let least = 99;
    for (let cell = 0; cell < model.n; cell += 1) {
      const count = popcount(d[cell]!);
      if (count < 2) continue;
      const weight = count + random() * 0.9;
      if (weight < least) {
        least = weight;
        pick = cell;
      }
    }
    if (pick < 0) {
      found.push(d.slice(0, model.n));
      return;
    }
    const values = bits(d[pick]!);
    while (values.length > 0) {
      const value = values.splice(Math.floor(random() * values.length), 1)[0]!;
      const trial = [...d];
      trial[pick] = 1 << value;
      if (propagate(model, trial, pick)) walk(trial);
      if (found.length >= limit) return;
    }
  };
  const d = [...model.d];
  if (propagate(model, d)) walk(d);
  return found;
}

export type Hint = { cell: number; value: number; why: string; area: number[]; trial: boolean };

/**
 * The next cell the player can settle. `known` is the board as filled in so far (−1: empty) and
 * must be right. Prefers a cell one constraint settles by itself from what is on the board.
 */
export function findHint(model: Model, known: readonly number[]): Hint | null {
  const d = [...model.d];
  for (const [cell, value] of known.entries()) if (value >= 0) d[cell] = 1 << value;
  const fresh = (cell: number, dom: Dom) => cell < model.n && (known[cell] ?? -1) < 0 && single(dom[cell]!);
  const given = (cell: number) => single(model.d[cell]!);
  for (const con of model.cons) {
    const trial = [...d];
    if (!con.f(trial)) continue;
    const cell = con.v.find((at) => fresh(at, trial) && !given(at));
    if (cell !== undefined) return { cell, value: bitIndex(trial[cell]!), why: con.why, area: con.v, trial: false };
  }
  for (let changed = true; changed; ) {
    changed = false;
    for (const con of model.cons) {
      const before = con.v.map((cell) => d[cell]!);
      if (!con.f(d)) return null;
      if (con.v.every((cell, at) => d[cell] === before[at])) continue;
      changed = true;
      const cell = con.v.find((at) => fresh(at, d) && !given(at));
      if (cell !== undefined) return { cell, value: bitIndex(d[cell]!), why: con.why, area: con.v, trial: false };
    }
  }
  // Nothing follows directly: find a value that quickly runs into a contradiction.
  for (let round = 0; round < 200; round += 1) {
    let struck = false;
    for (let cell = 0; cell < model.n && !struck; cell += 1) {
      if (single(d[cell]!)) continue;
      for (const value of bits(d[cell]!)) {
        const trial = [...d];
        trial[cell] = 1 << value;
        if (propagate(model, trial, cell, PROBE_STEPS)) continue;
        d[cell]! &= ~(1 << value);
        struck = true;
        if (single(d[cell]!)) return { cell, value: bitIndex(d[cell]!), why: "", area: [cell], trial: true };
        break;
      }
    }
    if (!struck) return null;
    if (!propagate(model, d)) return null;
    const cell = d.findIndex((_, at) => fresh(at, d) && !given(at));
    if (cell >= 0) return { cell, value: bitIndex(d[cell]!), why: "", area: [cell], trial: true };
  }
  return null;
}
