import type { Puzzle } from "./types.ts";

/**
 * A solver that follows the order people use: notes, singles, locks, attacks,
 * counting N colors in N lines, and only then trial placements. Every step is
 * named, so a puzzle can be described by the techniques a person needs.
 *
 * It is separate from `deduce.ts`: the pack's scores and checks still use
 * that solver. See docs/human-techniques.md.
 */

const UNKNOWN = 0;
const CAT = 1;
const OUT = 2;

export type HumanTechnique =
  | "memo"
  | "single"
  | "lock"
  | "attack"
  | "count-2"
  | "count-n"
  | "short-trial"
  | "long-trial"
  | "nested-trial";

/** Rough order of how hard a technique is for a person to find. */
export const HUMAN_TIER: Record<HumanTechnique, number> = {
  memo: 0,
  single: 1,
  lock: 2,
  attack: 3,
  "count-2": 5,
  "count-n": 6,
  "short-trial": 7,
  "long-trial": 8,
  "nested-trial": 8,
};

export const HUMAN_LABEL: Record<HumanTechnique, string> = {
  memo: "メモ",
  single: "残り1マス",
  lock: "1列そろい",
  attack: "色ふさぎ",
  "count-2": "2色の数え上げ",
  "count-n": "3色以上の数え上げ",
  "short-trial": "短い仮置き",
  "long-trial": "長い仮置き",
  "nested-trial": "仮置きの中の仮置き",
};

export type HumanMove = {
  technique: HumanTechnique;
  /** Cells that become a cat (one at most) or an ×. */
  cats: number[];
  marks: number[];
  /** Moves of the same technique available at that moment, this one included. */
  options: number;
  /** For counting moves: how many colors or lines were counted together. */
  span?: number;
  /** For trial moves: cats the trial forced before the contradiction. */
  chain?: number;
  /** What a person looks at to find the move. Used by hints. */
  why?: MoveWhy;
};

/**
 * The groups behind a move. `subject` is what the reasoning starts from:
 * the colors (region) or the lines (row or column) named first in a hint.
 */
export type MoveWhy = {
  subject: "region" | "line";
  axis: "row" | "col";
  regions: number[];
  lines: number[];
};

export type HumanTrace = {
  moves: HumanMove[];
  solved: boolean;
  /** True when the solver had no move left before the end. */
  stuck: boolean;
};

export type HumanSummary = {
  solved: boolean;
  hardest: HumanTechnique | null;
  hardestTier: number;
  counts: Partial<Record<HumanTechnique, number>>;
  /** Moves of tier 5 or more that were the only one of their kind available. */
  bottlenecks: number;
  /** Moves of tier 5 or more followed by at least two cats before the next such move. */
  climaxes: number;
  /** Longest run of moves of tier 1 or less with no harder move between. */
  longestEasyRun: number;
  /** Largest number of colors or lines counted together. */
  widestCount: number;
};

type Group = { kind: "row" | "col" | "region"; id: number; cells: number[] };

type Board = {
  size: number;
  regions: readonly number[];
  groups: Group[];
  rows: Group[];
  cols: Group[];
  regionGroups: Group[];
  /** Cells a cat on this cell rules out: same row, column, color, and the 8 around it. */
  sees: number[][];
  /** The same as bit sets, `words` 32-bit words per cell. */
  seeBits: Uint32Array[];
  words: number;
};

/** Short trials force at most this many cats before the contradiction. */
const SHORT_CHAIN = 2;
/** Counting is tried up to this many colors or lines at once. */
const MAX_SPAN = 5;
/** A line or color with this many open cells or fewer is where a person looks for a 色ふさぎ. */
const ATTACK_FEW = 4;

/**
 * `trials: false` stops where only a trial placement would go on (the trace ends stuck). Trials
 * on a big board can take minutes, and a generator that rejects any trial need not search them.
 */
export function traceHuman(puzzle: Puzzle, options: { trials?: boolean } = {}): HumanTrace {
  const finders = options.trials === false ? REASONED : ALL_FINDERS;
  const board = makeBoard(puzzle);
  const state = new Uint8Array(puzzle.regions.length);
  const moves: HumanMove[] = [];

  for (const given of puzzle.givens) place(board, state, given);

  for (let guard = 0; guard < state.length * 4; guard += 1) {
    if (isSolved(board, state)) return { moves, solved: true, stuck: false };
    if (isBroken(board, state)) return { moves, solved: false, stuck: false };
    const found = nextMoves(board, state, finders);
    if (found.length === 0) return { moves, solved: false, stuck: true };
    const move = { ...found[0]!, options: found.length };
    const notes: number[] = [];
    for (const cell of move.marks) state[cell] = OUT;
    for (const cat of move.cats) notes.push(...place(board, state, cat));
    moves.push(move);
    if (notes.length > 0) moves.push({ technique: "memo", cats: [], marks: notes, options: 1 });
  }
  return { moves, solved: isSolved(board, state), stuck: false };
}

export function summarizeHuman(trace: HumanTrace): HumanSummary {
  const counts: Partial<Record<HumanTechnique, number>> = {};
  let hardest: HumanTechnique | null = null;
  let bottlenecks = 0;
  let climaxes = 0;
  let longestEasyRun = 0;
  let easyRun = 0;
  let widestCount = 0;
  let catsSinceHard = -1;
  for (const move of trace.moves) {
    if (move.technique === "memo") continue;
    counts[move.technique] = (counts[move.technique] ?? 0) + 1;
    const tier = HUMAN_TIER[move.technique];
    if (hardest === null || tier > HUMAN_TIER[hardest]) hardest = move.technique;
    if (move.span) widestCount = Math.max(widestCount, move.span);
    if (tier <= 1) {
      easyRun += 1;
      longestEasyRun = Math.max(longestEasyRun, easyRun);
    } else {
      easyRun = 0;
    }
    if (tier >= 5) {
      if (catsSinceHard >= 2) climaxes += 1;
      catsSinceHard = 0;
      if (move.options === 1) bottlenecks += 1;
    } else if (catsSinceHard >= 0) {
      catsSinceHard += move.cats.length;
    }
  }
  if (catsSinceHard >= 2) climaxes += 1;
  return {
    solved: trace.solved,
    hardest,
    hardestTier: hardest === null ? 0 : HUMAN_TIER[hardest],
    counts,
    bottlenecks,
    climaxes,
    longestEasyRun,
    widestCount,
  };
}

/**
 * Moves of the cheapest technique from a board state given as cats and ×s.
 * `cats` are placed with their notes; `marks` are cells already ruled out.
 */
export function humanMovesAt(puzzle: Puzzle, cats: readonly number[], marks: readonly number[]): HumanMove[] {
  const board = makeBoard(puzzle);
  const state = new Uint8Array(puzzle.regions.length);
  for (const mark of marks) state[mark] = OUT;
  for (const cat of cats) place(board, state, cat);
  if (isSolved(board, state) || isBroken(board, state)) return [];
  const found = nextMoves(board, state);
  return found.map((move) => ({ ...move, options: found.length }));
}

/**
 * The hardest technique needed to reach the next cat from a board with only these cats on it
 * (the player's × are left out: finding them is part of the work). "trial" when reasoning
 * alone gets stuck; null when the board is solved or broken. A cat placed when this is attack or
 * harder broke through a spot where singles and locks had run out: the game calls it a ひらめき.
 */
export function breakthroughAt(puzzle: Puzzle, cats: readonly number[], marks: readonly number[] = []): HumanTechnique | "trial" | null {
  const board = makeBoard(puzzle);
  const state = new Uint8Array(puzzle.regions.length);
  for (const mark of marks) state[mark] = OUT;
  for (const cat of cats) place(board, state, cat);
  let hardest: HumanTechnique | null = null;
  for (let guard = 0; guard < state.length * 2; guard += 1) {
    if (isSolved(board, state) || isBroken(board, state)) return null;
    const found = nextMoves(board, state, REASONED);
    const move = found[0];
    if (!move) return "trial";
    if (hardest === null || HUMAN_TIER[move.technique] > HUMAN_TIER[hardest]) hardest = move.technique;
    if (move.cats.length > 0) return hardest;
    for (const cell of move.marks) state[cell] = OUT;
  }
  return hardest;
}

/** What a board of cats and ×s gives away: the easy part, then the hard moves left. */
export type Deductions = {
  /** Cells that singles and 1列そろい (with the cats they place and those cats' notes) rule out. */
  easy: Set<number>;
  /** Every 色ふさぎ and counting move on the board once the easy part is done. */
  hard: HumanMove[];
};

/**
 * Plays singles and locks from these cats and ×s until they run out, then lists every move of
 * attack or harder (not only the cheapest kind). A cell in `easy` needed no real thinking; a cell
 * only in some hard move's marks is a deduction. Empty when the board is solved or broken.
 */
export function deductionsAt(puzzle: Puzzle, cats: readonly number[], marks: readonly number[]): Deductions {
  const board = makeBoard(puzzle);
  const state = new Uint8Array(puzzle.regions.length);
  for (const mark of marks) state[mark] = OUT;
  for (const cat of cats) place(board, state, cat);
  const start = state.slice();
  const easy = new Set<number>();
  for (let guard = 0; guard < state.length * 2; guard += 1) {
    if (isSolved(board, state) || isBroken(board, state)) return { easy, hard: [] };
    const move = nextMoves(board, state, [singles, locks])[0];
    if (!move) break;
    for (const cell of move.marks) state[cell] = OUT;
    for (const cat of move.cats) place(board, state, cat);
  }
  state.forEach((value, cell) => {
    if (value === OUT && start[cell] !== OUT) easy.add(cell);
  });
  const hard: HumanMove[] = [];
  for (const find of REASONED.slice(2)) {
    const found = find(board, state);
    for (const move of found) hard.push({ ...move, options: found.length });
  }
  return { easy, hard };
}

/**
 * Places a person would look at for each technique, at the board state before a move.
 * single: lines and colors without a cat. lock: colors without a cat. attack: lines and colors
 * with 2 to ATTACK_FEW open cells, the ones a person checks for cells that see them all.
 * count[k]: colors that fit in k lines and lines that hold k colors or fewer, the narrow ones a
 * person would start counting from; k = 2..5. A person picks the partners while looking, so this
 * grows with the board, not with the number of combinations.
 */
export type ScanSpots = { single: number; lock: number; attack: number; count: number[] };

/** ScanSpots before every non-memo move of a trace, in order. */
export function scanSpots(puzzle: Puzzle, trace: HumanTrace): ScanSpots[] {
  const board = makeBoard(puzzle);
  const state = new Uint8Array(puzzle.regions.length);
  for (const given of puzzle.givens) place(board, state, given);
  const out: ScanSpots[] = [];
  for (const move of trace.moves) {
    if (move.technique !== "memo") out.push(spotsAt(board, state));
    for (const cell of move.marks) state[cell] = OUT;
    for (const cat of move.cats) place(board, state, cat);
  }
  return out;
}

/**
 * For analysis: how many moves each reasoned technique has (single, lock, attack, then counting
 * 2, 3, 4 and 5 colors) at the board state before every non-memo move of a trace.
 */
export function techniqueCounts(puzzle: Puzzle, trace: HumanTrace): number[][] {
  const board = makeBoard(puzzle);
  const state = new Uint8Array(puzzle.regions.length);
  for (const given of puzzle.givens) place(board, state, given);
  const out: number[][] = [];
  for (const move of trace.moves) {
    if (move.technique !== "memo") {
      const [single, lock, attack, two, more] = REASONED.map((find) => find(board, state));
      const bySpan = (span: number) => more!.filter((found) => found.span === span).length;
      out.push([single!.length, lock!.length, attack!.length, two!.length, bySpan(3), bySpan(4), bySpan(5)]);
    }
    for (const cell of move.marks) state[cell] = OUT;
    for (const cat of move.cats) place(board, state, cat);
  }
  return out;
}

function spotsAt(board: Board, state: Uint8Array): ScanSpots {
  const open = (group: Group) => !group.cells.some((cell) => state[cell] === CAT);
  const single = board.groups.filter(open).length;
  const openRegions = board.regionGroups.filter(open);
  // A 色ふさぎ is found from a line or color with only a few places left: which cells see them all?
  let attack = 0;
  for (const group of board.groups) {
    if (!open(group)) continue;
    const left = group.cells.filter((cell) => state[cell] === UNKNOWN).length;
    if (left >= 2 && left <= ATTACK_FEW) attack += 1;
  }
  const count = [0, 0, 0, 0, 0, 0];
  for (const lines of [board.rows, board.cols]) {
    // How many lines each open color still reaches, and how many colors each open line still holds.
    const regionWidth = openRegions.map((region) => {
      let mask = 0;
      for (const cell of region.cells) if (state[cell] === UNKNOWN) mask |= 1 << lineOf(board, lines, cell);
      return popcount(mask);
    });
    const lineWidth = lines.filter(open).map((line) => {
      let mask = 0;
      for (const cell of line.cells) if (state[cell] === UNKNOWN) mask |= 1 << board.regions[cell]!;
      return popcount(mask);
    });
    for (let k = 2; k <= MAX_SPAN; k += 1) {
      count[k]! += regionWidth.filter((width) => width <= k).length + lineWidth.filter((width) => width <= k).length;
    }
  }
  return { single, lock: openRegions.length, attack, count };
}

type Finder = (board: Board, state: Uint8Array) => Omit<HumanMove, "options">[];
const REASONED: Finder[] = [singles, locks, attacks, (b, s) => counting(b, s, 2, 2), (b, s) => counting(b, s, 3, MAX_SPAN)];
const ALL_FINDERS: Finder[] = [...REASONED, trials];

/** All moves of the cheapest technique that has any, in a stable order. */
function nextMoves(board: Board, state: Uint8Array, finders: readonly Finder[] = ALL_FINDERS): Omit<HumanMove, "options">[] {
  for (const find of finders) {
    const found = find(board, state);
    if (found.length > 0) return found;
  }
  return [];
}

function singles(board: Board, state: Uint8Array): Omit<HumanMove, "options">[] {
  const seen = new Set<number>();
  const out: Omit<HumanMove, "options">[] = [];
  for (const group of board.groups) {
    if (group.cells.some((cell) => state[cell] === CAT)) continue;
    const open = group.cells.filter((cell) => state[cell] === UNKNOWN);
    if (open.length !== 1 || seen.has(open[0]!)) continue;
    seen.add(open[0]!);
    out.push({ technique: "single", cats: [open[0]!], marks: [], why: whyOf(group) });
  }
  return out;
}

function locks(board: Board, state: Uint8Array): Omit<HumanMove, "options">[] {
  const out: Omit<HumanMove, "options">[] = [];
  const push = (marks: number[], why: MoveWhy) => {
    if (marks.length > 0) out.push({ technique: "lock", cats: [], marks, why });
  };
  for (const region of board.regionGroups) {
    if (region.cells.some((cell) => state[cell] === CAT)) continue;
    const open = region.cells.filter((cell) => state[cell] === UNKNOWN);
    if (open.length === 0) continue;
    for (const lines of [board.rows, board.cols]) {
      const ids = new Set(open.map((cell) => lineOf(board, lines, cell)));
      if (ids.size !== 1) continue;
      const line = lines[[...ids][0]!]!;
      push(
        line.cells.filter((cell) => state[cell] === UNKNOWN && board.regions[cell] !== region.id),
        { subject: "region", axis: line.kind === "col" ? "col" : "row", regions: [region.id], lines: [line.id] },
      );
    }
  }
  for (const lines of [board.rows, board.cols]) {
    for (const line of lines) {
      if (line.cells.some((cell) => state[cell] === CAT)) continue;
      const open = line.cells.filter((cell) => state[cell] === UNKNOWN);
      const colors = new Set(open.map((cell) => board.regions[cell]!));
      if (open.length === 0 || colors.size !== 1) continue;
      const region = board.regionGroups[[...colors][0]!]!;
      const inLine = new Set(line.cells);
      push(
        region.cells.filter((cell) => state[cell] === UNKNOWN && !inLine.has(cell)),
        { subject: "line", axis: line.kind === "col" ? "col" : "row", regions: [region.id], lines: [line.id] },
      );
    }
  }
  return out;
}

/** A cell whose cat would leave some row, column or color with no place. */
function attacks(board: Board, state: Uint8Array): Omit<HumanMove, "options">[] {
  // The cells that see every open cell of a group are the AND of what those cells see (seeing is
  // mutual). Each such cell is reported once, for the first group in board order, as before.
  const owner = new Int32Array(state.length).fill(-1);
  const openGroups = board.groups.filter((group) => !group.cells.some((cell) => state[cell] === CAT));
  const reach = new Uint32Array(board.words);
  openGroups.forEach((group, at) => {
    let first = true;
    for (const cell of group.cells) {
      if (state[cell] !== UNKNOWN) continue;
      const bits = board.seeBits[cell]!;
      if (first) reach.set(bits);
      else for (let word = 0; word < reach.length; word += 1) reach[word]! &= bits[word]!;
      first = false;
    }
    if (first) return;
    for (let word = 0; word < reach.length; word += 1) {
      let left = reach[word]!;
      while (left !== 0) {
        const low = left & -left;
        left ^= low;
        const cell = word * 32 + 31 - Math.clz32(low);
        if (owner[cell] === -1 && state[cell] === UNKNOWN && !inGroup(board, group, cell)) owner[cell] = at;
      }
    }
  });
  const out: Omit<HumanMove, "options">[] = [];
  for (let cell = 0; cell < state.length; cell += 1) {
    const at = owner[cell]!;
    if (at >= 0) out.push({ technique: "attack", cats: [], marks: [cell], why: whyOf(openGroups[at]!) });
  }
  return out;
}

function inGroup(board: Board, group: Group, cell: number): boolean {
  if (group.kind === "row") return Math.floor(cell / board.size) === group.id;
  if (group.kind === "col") return cell % board.size === group.id;
  return board.regions[cell] === group.id;
}

/**
 * N colors whose places all lie in N rows (or columns) own those lines, so
 * other colors leave them. The same holds for N lines inside N colors.
 */
function counting(board: Board, state: Uint8Array, minSpan: number, maxSpan: number): Omit<HumanMove, "options">[] {
  const out: Omit<HumanMove, "options">[] = [];
  const keys = new Set<string>();
  const technique: HumanTechnique = maxSpan <= 2 ? "count-2" : "count-n";
  const openRegions = board.regionGroups.filter((group) => !group.cells.some((cell) => state[cell] === CAT));
  for (const lines of [board.rows, board.cols]) {
    const axis: MoveWhy["axis"] = lines === board.rows ? "row" : "col";
    const openLines = lines.filter((line) => !line.cells.some((cell) => state[cell] === CAT));
    // Which lines each open color still reaches, and which colors each open line still holds, as bit masks.
    const regionIds = openRegions.map((region) => region.id);
    const regionMasks = openRegions.map((region) => {
      let mask = 0;
      for (const cell of region.cells) if (state[cell] === UNKNOWN) mask |= 1 << lineOf(board, lines, cell);
      return mask;
    });
    const lineIds = openLines.map((line) => line.id);
    const lineMasks = openLines.map((line) => {
      let mask = 0;
      for (const cell of line.cells) if (state[cell] === UNKNOWN) mask |= 1 << board.regions[cell]!;
      return mask;
    });
    for (let span = minSpan; span <= Math.min(maxSpan, Math.floor(openRegions.length / 2)); span += 1) {
      for (const [combo, covered] of tightSets(regionIds, regionMasks, span)) {
        const inCombo = new Set(combo);
        const marks: number[] = [];
        for (let cell = 0; cell < state.length; cell += 1) {
          if (state[cell] === UNKNOWN && hasBit(covered, lineOf(board, lines, cell)) && !inCombo.has(board.regions[cell]!)) marks.push(cell);
        }
        addCount(out, keys, technique, marks, span, { subject: "region", axis, regions: [...combo], lines: bitsOf(covered) });
      }
      for (const [combo, covered] of tightSets(lineIds, lineMasks, span)) {
        const inCombo = new Set(combo);
        const marks: number[] = [];
        for (let cell = 0; cell < state.length; cell += 1) {
          if (state[cell] === UNKNOWN && hasBit(covered, board.regions[cell]!) && !inCombo.has(lineOf(board, lines, cell))) marks.push(cell);
        }
        addCount(out, keys, technique, marks, span, { subject: "line", axis, regions: bitsOf(covered), lines: [...combo] });
      }
    }
  }
  return out;
}

/**
 * Every k of the items (in the order of the old combinations walk: lexicographic by position)
 * whose masks together cover exactly k bits, with that union. A partial pick that already covers
 * more than k bits cannot shrink back, so its extensions are skipped; that skips only picks the
 * full walk would have dropped, and keeps the order.
 */
function tightSets(ids: readonly number[], masks: readonly number[], k: number): [number[], number][] {
  const out: [number[], number][] = [];
  const pick: number[] = [];
  const walk = (start: number, covered: number) => {
    if (pick.length === k) {
      if (popcount(covered) === k) out.push([pick.slice(), covered]);
      return;
    }
    for (let i = start; i <= ids.length - (k - pick.length); i += 1) {
      const next = covered | masks[i]!;
      if (popcount(next) > k) continue;
      pick.push(ids[i]!);
      walk(i + 1, next);
      pick.pop();
    }
  };
  walk(0, 0);
  return out;
}

function hasBit(mask: number, bit: number): boolean {
  return ((mask >>> bit) & 1) === 1;
}

function bitsOf(mask: number): number[] {
  const out: number[] = [];
  for (let bit = 0; mask >>> bit !== 0; bit += 1) if (hasBit(mask, bit)) out.push(bit);
  return out;
}

function popcount(value: number): number {
  let bits = value - ((value >>> 1) & 0x55555555);
  bits = (bits & 0x33333333) + ((bits >>> 2) & 0x33333333);
  return (((bits + (bits >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

function addCount(out: Omit<HumanMove, "options">[], keys: Set<string>, technique: HumanTechnique, marks: number[], span: number, why: MoveWhy) {
  if (marks.length === 0) return;
  const key = marks.join(",");
  if (keys.has(key)) return;
  keys.add(key);
  out.push({ technique, cats: [], marks, span, why });
}

function whyOf(group: Group): MoveWhy {
  if (group.kind === "region") return { subject: "region", axis: "row", regions: [group.id], lines: [] };
  return { subject: "line", axis: group.kind, regions: [], lines: [group.id] };
}

/** Place a cat, follow singles and locks, and see whether something breaks. */
function trials(board: Board, state: Uint8Array): Omit<HumanMove, "options">[] {
  const short: Omit<HumanMove, "options">[] = [];
  const long: Omit<HumanMove, "options">[] = [];
  for (let cell = 0; cell < state.length; cell += 1) {
    if (state[cell] !== UNKNOWN) continue;
    const chain = trialChain(board, state, cell, false);
    if (chain === null) continue;
    const move = { technique: "short-trial" as HumanTechnique, cats: [], marks: [cell], chain };
    if (chain <= SHORT_CHAIN) short.push(move);
    else long.push({ ...move, technique: "long-trial" });
  }
  if (short.length > 0) return short;
  if (long.length > 0) return long;
  const nested: Omit<HumanMove, "options">[] = [];
  for (let cell = 0; cell < state.length; cell += 1) {
    if (state[cell] !== UNKNOWN) continue;
    const chain = trialChain(board, state, cell, true);
    if (chain !== null) nested.push({ technique: "nested-trial", cats: [], marks: [cell], chain });
  }
  return nested;
}

/** Cats forced before a contradiction, or null when the trial does not break. */
function trialChain(board: Board, base: Uint8Array, cell: number, nested: boolean): number | null {
  const state = base.slice();
  place(board, state, cell);
  let chain = 0;
  for (let guard = 0; guard < state.length * 2; guard += 1) {
    if (isBroken(board, state)) return chain;
    const single = singles(board, state)[0];
    if (single) {
      place(board, state, single.cats[0]!);
      chain += 1;
      continue;
    }
    const lock = locks(board, state)[0];
    if (lock) {
      for (const mark of lock.marks) state[mark] = OUT;
      continue;
    }
    if (nested) {
      const inner = innerTrial(board, state);
      if (inner !== null) {
        state[inner] = OUT;
        continue;
      }
    }
    break;
  }
  return isBroken(board, state) ? chain : null;
}

function innerTrial(board: Board, state: Uint8Array): number | null {
  for (let cell = 0; cell < state.length; cell += 1) {
    if (state[cell] === UNKNOWN && trialChain(board, state, cell, false) !== null) return cell;
  }
  return null;
}

/** Put a cat and return the cells it rules out. */
function place(board: Board, state: Uint8Array, cell: number): number[] {
  const ruled: number[] = [];
  state[cell] = CAT;
  for (const other of board.sees[cell]!) {
    if (state[other] === UNKNOWN) {
      state[other] = OUT;
      ruled.push(other);
    }
  }
  return ruled;
}

function isBroken(board: Board, state: Uint8Array): boolean {
  for (const group of board.groups) {
    let cats = 0;
    let open = 0;
    for (const cell of group.cells) {
      if (state[cell] === CAT) cats += 1;
      else if (state[cell] === UNKNOWN) open += 1;
    }
    if (cats > 1 || (cats === 0 && open === 0)) return true;
  }
  for (let cell = 0; cell < state.length; cell += 1) {
    if (state[cell] !== CAT) continue;
    for (const other of board.sees[cell]!) if (state[other] === CAT) return true;
  }
  return false;
}

function isSolved(board: Board, state: Uint8Array): boolean {
  let cats = 0;
  for (const value of state) if (value === CAT) cats += 1;
  return cats === board.size && !isBroken(board, state);
}

function lineOf(board: Board, lines: Group[], cell: number): number {
  return lines === board.rows ? Math.floor(cell / board.size) : cell % board.size;
}

/**
 * Boards are built from the colors alone, and scoring traces the same puzzle several times
 * (each orientation, then its scan spots), so the last few are kept. A cached board is used only
 * when the colors match cell for cell, so a regions array changed in place is never mistaken.
 */
const boardCache: Board[] = [];
const BOARD_CACHE = 16;

function makeBoard(puzzle: Puzzle): Board {
  for (const board of boardCache) {
    if (board.size === puzzle.size && sameColors(board.regions, puzzle.regions)) return board;
  }
  const board = buildBoard(puzzle.size, puzzle.regions.slice());
  boardCache.unshift(board);
  if (boardCache.length > BOARD_CACHE) boardCache.pop();
  return board;
}

function sameColors(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) if (a[index] !== b[index]) return false;
  return true;
}

function buildBoard(size: number, regions: readonly number[]): Board {
  const rows: Group[] = [];
  const cols: Group[] = [];
  const regionGroups: Group[] = [];
  for (let i = 0; i < size; i += 1) {
    rows.push({ kind: "row", id: i, cells: Array.from({ length: size }, (_, c) => i * size + c) });
    cols.push({ kind: "col", id: i, cells: Array.from({ length: size }, (_, r) => r * size + i) });
    regionGroups.push({ kind: "region", id: i, cells: [] });
  }
  regions.forEach((region, cell) => regionGroups[region]!.cells.push(cell));
  // In the order a Set of row, column, color and the 8 around would list them, without the cell itself.
  const stamp = new Int32Array(regions.length).fill(-1);
  const sees = regions.map((region, cell) => {
    const row = Math.floor(cell / size);
    const col = cell % size;
    const list: number[] = [];
    const add = (other: number) => {
      if (stamp[other] === cell) return;
      stamp[other] = cell;
      list.push(other);
    };
    for (const other of rows[row]!.cells) add(other);
    for (const other of cols[col]!.cells) add(other);
    for (const other of regionGroups[region]!.cells) add(other);
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        const r = row + dr;
        const c = col + dc;
        if (r >= 0 && c >= 0 && r < size && c < size) add(r * size + c);
      }
    }
    list.splice(list.indexOf(cell), 1);
    return list;
  });
  const words = Math.ceil(regions.length / 32);
  const seeBits = sees.map((list) => {
    const bits = new Uint32Array(words);
    for (const other of list) bits[other >>> 5]! |= 1 << (other & 31);
    return bits;
  });
  return { size, regions, groups: [...rows, ...cols, ...regionGroups], rows, cols, regionGroups, sees, seeBits, words };
}



/**
 * Wrong guesses along the reasoned path (research: Pelánek's refutation score). At the start and
 * after each cat, every open cell that is not in the answer is tried as a cat and followed with
 * singles and line locks only. `slow` counts the ones that do not break that way (a guess there
 * leads a player on), `tempting` those of them that sit in a line or color with only 2 open cells.
 */
export function wrongGuesses(puzzle: Puzzle, trace: HumanTrace): { checkpoints: number; wrong: number; slow: number; tempting: number; maxSlowShare: number } {
  const board = makeBoard(puzzle);
  const state = new Uint8Array(puzzle.regions.length);
  for (const given of puzzle.givens) place(board, state, given);
  const answer = new Set(puzzle.solution.map((col, row) => row * puzzle.size + col));
  let checkpoints = 0;
  let wrong = 0;
  let slow = 0;
  let tempting = 0;
  let maxSlowShare = 0;
  const check = () => {
    checkpoints += 1;
    let w = 0;
    let s = 0;
    for (let cell = 0; cell < state.length; cell += 1) {
      if (state[cell] !== UNKNOWN || answer.has(cell)) continue;
      w += 1;
      if (trialChain(board, state, cell, false) !== null) continue;
      s += 1;
      const narrow = board.groups.some((group) => group.cells.includes(cell) && group.cells.filter((c) => state[c] === UNKNOWN).length === 2 && !group.cells.some((c) => state[c] === CAT));
      if (narrow) tempting += 1;
    }
    wrong += w;
    slow += s;
    if (w > 0) maxSlowShare = Math.max(maxSlowShare, s / w);
  };
  check();
  for (const move of trace.moves) {
    if (move.technique === "memo") continue;
    for (const cell of move.marks) state[cell] = OUT;
    for (const cat of move.cats) place(board, state, cat);
    if (move.cats.length > 0 && !isSolved(board, state)) check();
  }
  return { checkpoints, wrong, slow, tempting, maxSlowShare };
}
