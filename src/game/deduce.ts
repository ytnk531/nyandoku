import { paintFor } from "./palette.ts";
import type { Puzzle, Step, Technique } from "./types.ts";

const UNKNOWN = 0;
const CAT = 1;
const OUT = 2;

type GroupKind = "row" | "col" | "region";

type Group = {
  kind: GroupKind;
  id: number;
  cells: number[];
};

export type Trace = {
  steps: Step[];
  solved: boolean;
  contradicted: boolean;
  techniques: Technique[];
};

type Options = {
  locks: boolean;
  contradiction: boolean;
  /** 1 = one assumption. 2 = an assumption may itself use one assumption. */
  depth?: 1 | 2;
};

export function tracePuzzle(puzzle: Puzzle, options: Options): Trace {
  const size = puzzle.size;
  const state = new Uint8Array(puzzle.regions.length);
  const steps: Step[] = [];
  const techniques = new Set<Technique>();
  const groups = buildGroups(size, puzzle.regions);
  let contradicted = false;

  const note = (technique: Technique) => {
    techniques.add(technique);
  };

  let markMeta: { depth?: 2 | 3; candidates?: number } | undefined;
  const eliminate = (index: number, technique: Technique, record: boolean): "changed" | "same" | "boom" => {
    if (state[index] === CAT) return "boom";
    if (state[index] === OUT) return "same";
    state[index] = OUT;
    if (record) {
      note(technique);
      const row = Math.floor(index / size);
      const col = index % size;
      steps.push({
        index,
        kind: "mark",
        technique,
        reason: explain(puzzle, technique, row, col, puzzle.regions[index]!),
        ...markMeta,
      });
      markMeta = undefined;
    }
    return "changed";
  };

  const placeCat = (index: number, technique: Technique, record: boolean): boolean => {
    if (state[index] === OUT) return false;
    if (!canPlace(state, size, puzzle.regions, index)) return false;
    state[index] = CAT;
    if (record && technique !== "given") {
      note(technique);
      const row = Math.floor(index / size);
      const col = index % size;
      steps.push({
        index,
        kind: "cat",
        technique,
        reason: explain(puzzle, technique, row, col, puzzle.regions[index]!),
      });
    } else if (technique === "given") {
      note("given");
    }
    const row = Math.floor(index / size);
    const col = index % size;
    const region = puzzle.regions[index]!;
    let boom = false;
    const mark = (cell: number, techniqueName: Technique) => {
      if (cell === index) return;
      const result = eliminate(cell, techniqueName, record);
      if (result === "boom") boom = true;
    };
    for (let c = 0; c < size; c += 1) mark(row * size + c, "row-taken");
    for (let r = 0; r < size; r += 1) mark(r * size + col, "col-taken");
    for (let cell = 0; cell < state.length; cell += 1) {
      if (puzzle.regions[cell] === region) mark(cell, "region-taken");
    }
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        if (dr === 0 && dc === 0) continue;
        const rr = row + dr;
        const cc = col + dc;
        if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
        mark(rr * size + cc, "neighbor");
      }
    }
    if (boom) contradicted = true;
    return !boom;
  };

  for (const given of puzzle.givens) {
    if (!placeCat(given, "given", true)) contradicted = true;
  }

  const applySingles = (record: boolean): boolean => {
    let changed = false;
    for (const group of groups) {
      let cats = 0;
      const unknown: number[] = [];
      for (const cell of group.cells) {
        if (state[cell] === CAT) cats += 1;
        else if (state[cell] === UNKNOWN) unknown.push(cell);
      }
      if (cats > 1) {
        contradicted = true;
        return changed;
      }
      if (cats === 1) continue;
      if (unknown.length === 0) {
        contradicted = true;
        return changed;
      }
      if (unknown.length === 1) {
        const technique: Technique =
          group.kind === "row" ? "row-single" : group.kind === "col" ? "col-single" : "region-single";
        if (!placeCat(unknown[0]!, technique, record)) {
          contradicted = true;
          return changed;
        }
        changed = true;
      }
    }
    return changed;
  };

  const applyLocks = (record: boolean): boolean => {
    let changed = false;
    const markList = (cells: number[], technique: Technique) => {
      for (const cell of cells) {
        const result = eliminate(cell, technique, record);
        if (result === "boom") {
          contradicted = true;
          return;
        }
        if (result === "changed") changed = true;
      }
    };

    for (const group of groups) {
      if (group.kind !== "region") continue;
      const unknown = group.cells.filter((cell) => state[cell] === UNKNOWN);
      if (unknown.length === 0) continue;
      const rows = new Set(unknown.map((cell) => Math.floor(cell / size)));
      const cols = new Set(unknown.map((cell) => cell % size));
      if (rows.size === 1) {
        const row = [...rows][0]!;
        const victims: number[] = [];
        for (let col = 0; col < size; col += 1) {
          const cell = row * size + col;
          if (puzzle.regions[cell] !== group.id && state[cell] === UNKNOWN) victims.push(cell);
        }
        markList(victims, "region-lock-row");
      }
      if (cols.size === 1) {
        const col = [...cols][0]!;
        const victims: number[] = [];
        for (let row = 0; row < size; row += 1) {
          const cell = row * size + col;
          if (puzzle.regions[cell] !== group.id && state[cell] === UNKNOWN) victims.push(cell);
        }
        markList(victims, "region-lock-col");
      }
    }

    for (const group of groups) {
      if (group.kind === "region") continue;
      if (group.cells.some((cell) => state[cell] === CAT)) continue;
      const unknown = group.cells.filter((cell) => state[cell] === UNKNOWN);
      if (unknown.length === 0) continue;
      const regionIds = new Set(unknown.map((cell) => puzzle.regions[cell]!));
      if (regionIds.size !== 1) continue;
      const region = [...regionIds][0]!;
      const victims: number[] = [];
      for (let cell = 0; cell < state.length; cell += 1) {
        if (puzzle.regions[cell] !== region || state[cell] !== UNKNOWN) continue;
        const row = Math.floor(cell / size);
        const col = cell % size;
        const inside = group.kind === "row" ? row === group.id : col === group.id;
        if (!inside) victims.push(cell);
      }
      markList(victims, group.kind === "row" ? "row-lock-region" : "col-lock-region");
    }
    return changed;
  };

  const settle = (record: boolean, withContradiction: boolean) => {
    for (let guard = 0; guard < size * size * 4 && !contradicted; guard += 1) {
      if (applySingles(record)) continue;
      if (options.locks && applyLocks(record)) continue;
      if (withContradiction && applyOneContradiction(record)) continue;
      if (withContradiction && options.depth === 2 && applyNested(record)) continue;
      break;
    }
  };

  const applyNested = (record: boolean): boolean => {
    const unknown: number[] = [];
    for (let index = 0; index < state.length; index += 1) {
      if (state[index] === UNKNOWN) unknown.push(index);
    }
    if (unknown.length === 0) return false;
    unknown.sort((a, b) => regionUnknowns(state, puzzle.regions, a) - regionUnknowns(state, puzzle.regions, b) || a - b);
    for (const index of unknown) {
      if (!assumptionContradicts(state, size, puzzle, groups, index)) continue;
      markMeta = { depth: 3, candidates: unknown.length };
      const result = eliminate(index, "contradiction", record);
      if (result === "boom") {
        contradicted = true;
        return false;
      }
      return result === "changed";
    }
    return false;
  };

  const applyOneContradiction = (record: boolean): boolean => {
    const unknown: number[] = [];
    for (let index = 0; index < state.length; index += 1) {
      if (state[index] === UNKNOWN) unknown.push(index);
    }
    unknown.sort((a, b) => regionUnknowns(state, puzzle.regions, a) - regionUnknowns(state, puzzle.regions, b) || a - b);
    for (const index of unknown) {
      if (!trialContradicts(state, size, puzzle, groups, index)) continue;
      markMeta = { depth: 2, candidates: unknown.length };
      const result = eliminate(index, "contradiction", record);
      if (result === "boom") {
        contradicted = true;
        return false;
      }
      return result === "changed";
    }
    return false;
  };

  settle(true, options.contradiction);

  let cats = 0;
  for (let row = 0; row < size; row += 1) {
    const col = puzzle.solution[row]!;
    if (state[row * size + col] === CAT) cats += 1;
  }
  return {
    steps,
    solved: cats === size && !contradicted,
    contradicted,
    techniques: [...techniques],
  };
}

export function wrongCatIndexes(puzzle: Puzzle, user: readonly ("empty" | "mark" | "cat")[]): number[] {
  const solution = new Set(puzzle.solution.map((col, row) => row * puzzle.size + col));
  const bad: number[] = [];
  user.forEach((cell, index) => {
    if (cell === "cat" && !solution.has(index)) bad.push(index);
  });
  return bad;
}

export function nextGuidance(
  puzzle: Puzzle,
  user: readonly ("empty" | "mark" | "cat")[],
): Step | null {
  const wrong = wrongCatIndexes(puzzle, user);
  if (wrong.length > 0) {
    const index = wrong[0]!;
    const row = Math.floor(index / puzzle.size);
    const col = index % puzzle.size;
    return {
      index,
      kind: "mark",
      technique: "contradiction",
      reason: `${row + 1}行${col + 1}列のねこは、この先どこかの居場所をふさいでしまいます。`,
    };
  }
  const trace = tracePuzzle(puzzle, { locks: true, contradiction: true, depth: 2 });
  const given = new Set(puzzle.givens);
  for (const step of trace.steps) {
    if (given.has(step.index)) continue;
    const current = user[step.index] ?? "empty";
    if (step.kind === "cat") {
      if (current !== "cat") return step;
      continue;
    }
    if (current === "empty") return step;
  }
  return null;
}

function trialContradicts(
  base: Uint8Array,
  size: number,
  puzzle: Puzzle,
  groups: Group[],
  index: number,
): boolean {
  if (base[index] !== UNKNOWN) return false;
  if (!canPlace(base, size, puzzle.regions, index)) return true;
  const state = base.slice();
  const scratch: Puzzle = puzzle;
  let boom = false;
  const eliminate = (cell: number): void => {
    if (cell === index) return;
    if (state[cell] === CAT) boom = true;
    else if (state[cell] === UNKNOWN) state[cell] = OUT;
  };
  state[index] = CAT;
  const row = Math.floor(index / size);
  const col = index % size;
  const region = scratch.regions[index]!;
  for (let c = 0; c < size; c += 1) eliminate(row * size + c);
  for (let r = 0; r < size; r += 1) eliminate(r * size + col);
  for (let cell = 0; cell < state.length; cell += 1) {
    if (scratch.regions[cell] === region) eliminate(cell);
  }
  for (let dr = -1; dr <= 1; dr += 1) {
    for (let dc = -1; dc <= 1; dc += 1) {
      if (dr === 0 && dc === 0) continue;
      const rr = row + dr;
      const cc = col + dc;
      if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
      eliminate(rr * size + cc);
    }
  };
  if (boom) return true;

  for (let guard = 0; guard < size * size * 3 && !boom; guard += 1) {
    let changed = false;
    for (const group of groups) {
      let cats = 0;
      const unknown: number[] = [];
      for (const cell of group.cells) {
        if (state[cell] === CAT) cats += 1;
        else if (state[cell] === UNKNOWN) unknown.push(cell);
      }
      if (cats > 1 || (cats === 0 && unknown.length === 0)) return true;
      if (cats === 0 && unknown.length === 1) {
        const only = unknown[0]!;
        if (!canPlace(state, size, scratch.regions, only)) return true;
        state[only] = CAT;
        const r = Math.floor(only / size);
        const c = only % size;
        const reg = scratch.regions[only]!;
        const wipe = (cell: number) => {
          if (cell === only) return;
          if (state[cell] === CAT) boom = true;
          else if (state[cell] === UNKNOWN) {
            state[cell] = OUT;
            changed = true;
          }
        };
        for (let cc = 0; cc < size; cc += 1) wipe(r * size + cc);
        for (let rr = 0; rr < size; rr += 1) wipe(rr * size + c);
        for (let cell = 0; cell < state.length; cell += 1) {
          if (scratch.regions[cell] === reg) wipe(cell);
        }
        for (let dr = -1; dr <= 1; dr += 1) {
          for (let dc = -1; dc <= 1; dc += 1) {
            if (dr === 0 && dc === 0) continue;
            const rr = r + dr;
            const cc = c + dc;
            if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
            wipe(rr * size + cc);
          }
        }
        if (boom) return true;
        changed = true;
      }
    }
    if (boom) return true;
    if (!changed) break;
  }
  return boom || groupIsEmpty(state, groups);
}

/** Assume `index` is a cat, then allow one nested assumption. True when that dies. */
function assumptionContradicts(
  base: Uint8Array,
  size: number,
  puzzle: Puzzle,
  groups: Group[],
  index: number,
): boolean {
  if (base[index] !== UNKNOWN) return false;
  if (!canPlace(base, size, puzzle.regions, index)) return true;
  const state = base.slice();
  let boom = false;
  const wipe = (origin: number, cell: number) => {
    if (cell === origin) return;
    if (state[cell] === CAT) boom = true;
    else if (state[cell] === UNKNOWN) state[cell] = OUT;
  };
  const place = (origin: number) => {
    state[origin] = CAT;
    const row = Math.floor(origin / size);
    const col = origin % size;
    const region = puzzle.regions[origin]!;
    for (let c = 0; c < size; c += 1) wipe(origin, row * size + c);
    for (let r = 0; r < size; r += 1) wipe(origin, r * size + col);
    for (let cell = 0; cell < state.length; cell += 1) {
      if (puzzle.regions[cell] === region) wipe(origin, cell);
    }
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        if (dr === 0 && dc === 0) continue;
        const rr = row + dr;
        const cc = col + dc;
        if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
        wipe(origin, rr * size + cc);
      }
    }
  };
  place(index);
  if (boom) return true;

  for (let guard = 0; guard < size * size * 4 && !boom; guard += 1) {
    let changed = false;
    for (const group of groups) {
      let cats = 0;
      const unknown: number[] = [];
      for (const cell of group.cells) {
        if (state[cell] === CAT) cats += 1;
        else if (state[cell] === UNKNOWN) unknown.push(cell);
      }
      if (cats > 1 || (cats === 0 && unknown.length === 0)) return true;
      if (cats === 0 && unknown.length === 1) {
        const only = unknown[0]!;
        if (!canPlace(state, size, puzzle.regions, only)) return true;
        place(only);
        if (boom) return true;
        changed = true;
      }
    }
    if (changed) continue;
    const locks = applyLockCopy(state, size, puzzle, groups);
    if (locks === "boom") return true;
    if (locks) {
      changed = true;
      continue;
    }
    const candidates: number[] = [];
    for (let cell = 0; cell < state.length; cell += 1) {
      if (state[cell] === UNKNOWN) candidates.push(cell);
    }
    candidates.sort((a, b) => regionUnknowns(state, puzzle.regions, a) - regionUnknowns(state, puzzle.regions, b) || a - b);
    let eliminated = false;
    for (const cell of candidates) {
      if (!trialContradicts(state, size, puzzle, groups, cell)) continue;
      if (state[cell] === CAT) return true;
      if (state[cell] === UNKNOWN) {
        state[cell] = OUT;
        eliminated = true;
        break;
      }
    }
    if (eliminated) continue;
    break;
  }
  return boom || groupIsEmpty(state, groups);
}

function applyLockCopy(state: Uint8Array, size: number, puzzle: Puzzle, groups: Group[]): boolean | "boom" {
  let changed = false;
  let boom = false;
  const mark = (cell: number) => {
    if (state[cell] === CAT) boom = true;
    if (state[cell] !== UNKNOWN) return;
    state[cell] = OUT;
    changed = true;
  };
  for (const group of groups) {
    if (group.kind !== "region") continue;
    const unknown = group.cells.filter((cell) => state[cell] === UNKNOWN);
    if (unknown.length === 0) continue;
    const rows = new Set(unknown.map((cell) => Math.floor(cell / size)));
    const cols = new Set(unknown.map((cell) => cell % size));
    if (rows.size === 1) {
      const row = [...rows][0]!;
      for (let col = 0; col < size; col += 1) {
        const cell = row * size + col;
        if (puzzle.regions[cell] !== group.id) mark(cell);
      }
    }
    if (cols.size === 1) {
      const col = [...cols][0]!;
      for (let row = 0; row < size; row += 1) {
        const cell = row * size + col;
        if (puzzle.regions[cell] !== group.id) mark(cell);
      }
    }
  }
  for (const group of groups) {
    if (group.kind === "region") continue;
    if (group.cells.some((cell) => state[cell] === CAT)) continue;
    const unknown = group.cells.filter((cell) => state[cell] === UNKNOWN);
    if (unknown.length === 0) continue;
    const regionIds = new Set(unknown.map((cell) => puzzle.regions[cell]!));
    if (regionIds.size !== 1) continue;
    const region = [...regionIds][0]!;
    for (let cell = 0; cell < state.length; cell += 1) {
      if (puzzle.regions[cell] !== region || state[cell] !== UNKNOWN) continue;
      const row = Math.floor(cell / size);
      const col = cell % size;
      const inside = group.kind === "row" ? row === group.id : col === group.id;
      if (!inside) mark(cell);
    }
  }
  return boom ? "boom" : changed;
}

function groupIsEmpty(state: Uint8Array, groups: Group[]): boolean {
  for (const group of groups) {
    let cats = 0;
    let unknown = 0;
    for (const cell of group.cells) {
      if (state[cell] === CAT) cats += 1;
      else if (state[cell] === UNKNOWN) unknown += 1;
    }
    if (cats === 0 && unknown === 0) return true;
    if (cats > 1) return true;
  }
  return false;
}

function canPlace(state: Uint8Array, size: number, regions: readonly number[], index: number): boolean {
  if (state[index] === OUT) return false;
  const row = Math.floor(index / size);
  const col = index % size;
  const region = regions[index];
  for (let cell = 0; cell < state.length; cell += 1) {
    if (cell === index || state[cell] !== CAT) continue;
    const r = Math.floor(cell / size);
    const c = cell % size;
    if (r === row || c === col || regions[cell] === region) return false;
    if (Math.max(Math.abs(r - row), Math.abs(c - col)) <= 1) return false;
  }
  return true;
}

function regionUnknowns(state: Uint8Array, regions: readonly number[], index: number): number {
  const region = regions[index];
  let count = 0;
  for (let cell = 0; cell < state.length; cell += 1) {
    if (regions[cell] === region && state[cell] === UNKNOWN) count += 1;
  }
  return count;
}

function buildGroups(size: number, regions: readonly number[]): Group[] {
  const groups: Group[] = [];
  for (let row = 0; row < size; row += 1) {
    const cells: number[] = [];
    for (let col = 0; col < size; col += 1) cells.push(row * size + col);
    groups.push({ kind: "row", id: row, cells });
  }
  for (let col = 0; col < size; col += 1) {
    const cells: number[] = [];
    for (let row = 0; row < size; row += 1) cells.push(row * size + col);
    groups.push({ kind: "col", id: col, cells });
  }
  for (let id = 0; id < size; id += 1) {
    const cells: number[] = [];
    for (let cell = 0; cell < regions.length; cell += 1) {
      if (regions[cell] === id) cells.push(cell);
    }
    groups.push({ kind: "region", id, cells });
  }
  return groups;
}

export function explain(puzzle: Puzzle, technique: Technique, row: number, col: number, region: number): string {
  const place = `${row + 1}行${col + 1}列`;
  const color = paintFor(puzzle)[region]?.name ?? "この色";
  switch (technique) {
    case "given":
      return "はじめからいるねこです。";
    case "row-taken":
      return `${row + 1}行目には、もうねこがいます。${place}は置けません。`;
    case "col-taken":
      return `${col + 1}列目には、もうねこがいます。${place}は置けません。`;
    case "region-taken":
      return `${color}のエリアには、もうねこがいます。${place}は置けません。`;
    case "neighbor":
      return `ねこのまわり（斜めも）には置けません。${place}を見てみましょう。`;
    case "row-single":
      return `${row + 1}行目で残っているのは${place}だけです。`;
    case "col-single":
      return `${col + 1}列目で残っているのは${place}だけです。`;
    case "region-single":
      return `${color}で残っているのは${place}だけです。`;
    case "region-lock-row":
      return `ある色の候補が${row + 1}行目にそろっています。${place}は別の色なので置けません。`;
    case "region-lock-col":
      return `ある色の候補が${col + 1}列目にそろっています。${place}は別の色なので置けません。`;
    case "row-lock-region":
      return `${row + 1}行目の候補が一つの色にそろっています。その色のほかの行、${place}は置けません。`;
    case "col-lock-region":
      return `${col + 1}列目の候補が一つの色にそろっています。その色のほかの列、${place}は置けません。`;
    case "contradiction":
      return `${place}に置くと、どこかの行・列・色の居場所がなくなります。`;
  }
}
