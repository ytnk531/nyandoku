import type { Con, Model } from "./engine.ts";

/**
 * One board as stored in src/ura/packs/<game>.json. `s` is the answer, one base-36 digit per cell;
 * clues that follow from the answer (sums, counts) are worked out from it instead of being stored.
 */
export type Puzzle = {
  w: number;
  h: number;
  s: string;
  /** Regions (cages, rooms, tanks), one letter per cell. */
  r?: string;
  /** Which cells start filled in, "1" per given. */
  g?: string;
  /** Which clues are shown, "1" per clue. */
  c?: string;
  /** Extra per-cell marks: trees, walls, dominoes, printed numbers. */
  b?: string;
  /** Opened cells at the start, or island positions. */
  o?: number[];
  /** Name of the finished picture. */
  t?: string;
};

export type Group = "number" | "place" | "paint" | "line";

export type Game = {
  id: string;
  name: string;
  group: Group;
  /** One line for the room list. */
  lead: string;
  rules: string[];
  /** A 24×24 pictogram. */
  icon: string;
  /**
   * How it is played. pad: pick a cell, then a value. cycle: tap to go through `values`.
   * mine: open or flag. edge / bridge: tap between points. rect: drag a rectangle.
   */
  kind: "pad" | "cycle" | "mine" | "edge" | "bridge" | "rect";
  /** Values offered, in tap or keypad order. */
  values: (p: Puzzle) => number[];
  /** How a value is read out and shown on the keypad. */
  label: (value: number) => string;
  /** `opened` matters only to games whose clues appear as cells open. */
  model: (p: Puzzle, state?: readonly number[]) => Model;
  solution?: (p: Puzzle) => number[];
  /** Room around the board for clues: top, right, bottom, left, in cells. */
  margin?: (p: Puzzle) => [number, number, number, number];
  /** What lies under the player's marks and never changes. */
  under: (p: Puzzle) => string;
  /** A player's (or given) value in cell x, y. */
  mark: (value: number, x: number, y: number, cell: number, p: Puzzle, state: readonly number[]) => string;
  /** Drawn over the marks (numbers that must stay readable on painted cells). */
  over?: (p: Puzzle, state: readonly number[]) => string;
};

export const LETTERS = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
export const U = 40;

export const solutionOf = (game: Game, p: Puzzle): number[] => game.solution?.(p) ?? [...p.s].map((char) => parseInt(char, 36));
export const flags = (text: string | undefined, length: number) => Array.from({ length }, (_, index) => text?.[index] === "1");
export const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, index) => from + index);
export const maskOf = (values: number[]) => values.reduce((mask, value) => mask | (1 << value), 0);

export function rowsOf(w: number, h: number): number[][] {
  return range(0, h - 1).map((y) => range(0, w - 1).map((x) => y * w + x));
}
export function colsOf(w: number, h: number): number[][] {
  return range(0, w - 1).map((x) => range(0, h - 1).map((y) => y * w + x));
}
export function near4(w: number, h: number): number[][] {
  return range(0, w * h - 1).map((cell) => {
    const x = cell % w;
    const y = Math.floor(cell / w);
    return [...(y > 0 ? [cell - w] : []), ...(x > 0 ? [cell - 1] : []), ...(x < w - 1 ? [cell + 1] : []), ...(y < h - 1 ? [cell + w] : [])];
  });
}
export function near8(w: number, h: number): number[][] {
  return range(0, w * h - 1).map((cell) => {
    const x = cell % w;
    const y = Math.floor(cell / w);
    const out: number[] = [];
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) if ((dx || dy) && x + dx >= 0 && x + dx < w && y + dy >= 0 && y + dy < h) out.push(cell + dy * w + dx);
    return out;
  });
}
/** The cells of each region, in the order of their letters. */
export function regionsOf(r: string): number[][] {
  const groups = new Map<string, number[]>();
  for (const [cell, letter] of [...r].entries()) {
    if (letter === ".") continue;
    groups.set(letter, [...(groups.get(letter) ?? []), cell]);
  }
  return [...groups.entries()].sort(([a], [b]) => LETTERS.indexOf(a) - LETTERS.indexOf(b)).map(([, cells]) => cells);
}
/** Every pair of neighbors once (orthogonal). */
export function sides(w: number, h: number): [number, number][] {
  return near4(w, h).flatMap((list, cell) => list.filter((to) => to > cell).map((to): [number, number] => [cell, to]));
}
export function blocks2(w: number, h: number): number[][] {
  return range(0, (w - 1) * (h - 1) - 1).map((index) => {
    const cell = Math.floor(index / (w - 1)) * w + (index % (w - 1));
    return [cell, cell + 1, cell + w, cell + w + 1];
  });
}

/** Starting values: givens are fixed to the answer, the rest may be anything in `all`. */
export function startWith(p: Puzzle, all: number, given = p.g): number[] {
  return [...p.s].map((char, cell) => (given?.[cell] === "1" ? 1 << parseInt(char, 36) : all));
}
export const model = (d: number[], cons: Con[], n = d.length): Model => ({ d, cons, n });

// Drawing. Everything is SVG text in units of U per cell; colors live in ura.css.

export const text = (x: number, y: number, value: string | number, cls = "clue", size = 20) =>
  `<text class="${cls}" x="${x}" y="${y}" font-size="${size}" text-anchor="middle" dominant-baseline="central">${value}</text>`;
export const mid = (cell: number, w: number): [number, number] => [(cell % w) * U + U / 2, Math.floor(cell / w) * U + U / 2];
export const cellRect = (cell: number, w: number, cls: string, inset = 0) =>
  `<rect class="${cls}" x="${(cell % w) * U + inset}" y="${Math.floor(cell / w) * U + inset}" width="${U - inset * 2}" height="${U - inset * 2}"/>`;

export function grid(w: number, h: number): string {
  let path = "";
  for (let x = 1; x < w; x += 1) path += `M${x * U} 0V${h * U}`;
  for (let y = 1; y < h; y += 1) path += `M0 ${y * U}H${w * U}`;
  return `<rect class="sheet" width="${w * U}" height="${h * U}"/><path class="thin" d="${path}"/>${frame(w, h)}`;
}
export const frame = (w: number, h: number) => `<rect class="thick" width="${w * U}" height="${h * U}"/>`;

/** Thick lines between cells of different regions. */
export function walls(w: number, h: number, r: string): string {
  let path = "";
  for (const [a, b] of sides(w, h)) {
    if (r[a] === r[b]) continue;
    const x = (b % w) * U;
    const y = Math.floor(b / w) * U;
    path += b === a + 1 ? `M${x} ${y}v${U}` : `M${x} ${y}h${U}`;
  }
  return `<path class="thick" d="${path}"/>`;
}
/** Dashed outlines just inside each region (cages). */
export function cages(w: number, h: number, r: string): string {
  const gap = 3.5;
  let path = "";
  const same = (cell: number, x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && r[y * w + x] === r[cell];
  for (let cell = 0; cell < w * h; cell += 1) {
    const x = cell % w;
    const y = Math.floor(cell / w);
    const left = x * U + (same(cell, x - 1, y) ? 0 : gap);
    const right = (x + 1) * U - (same(cell, x + 1, y) ? 0 : gap);
    const top = y * U + (same(cell, x, y - 1) ? 0 : gap);
    const bottom = (y + 1) * U - (same(cell, x, y + 1) ? 0 : gap);
    if (!same(cell, x, y - 1)) path += `M${left} ${y * U + gap}H${right}`;
    if (!same(cell, x, y + 1)) path += `M${left} ${(y + 1) * U - gap}H${right}`;
    if (!same(cell, x - 1, y)) path += `M${x * U + gap} ${top}V${bottom}`;
    if (!same(cell, x + 1, y)) path += `M${(x + 1) * U - gap} ${top}V${bottom}`;
  }
  return `<path class="cage" d="${path}"/>`;
}
export const cageLabel = (cell: number, w: number, value: string | number) =>
  `<text class="clue small" x="${(cell % w) * U + 6}" y="${Math.floor(cell / w) * U + 13}" font-size="11">${value}</text>`;

/** Counts above the columns and left of the rows. */
export function counts(w: number, h: number, value: (cell: number) => number): string {
  const total = (cells: number[]) => cells.filter((cell) => value(cell) === 1).length;
  return (
    colsOf(w, h).map((cells, x) => text(x * U + U / 2, -U * 0.4, total(cells), "clue", 18)).join("") +
    rowsOf(w, h).map((cells, y) => text(-U * 0.4, y * U + U / 2, total(cells), "clue", 18)).join("")
  );
}

export const digitMark = (value: number, x: number, y: number) => text(x, y, value, "ink", 23);
/** Lower and smaller, clear of a label in the cell's corner. */
export const lowDigitMark = (value: number, x: number, y: number) => text(x, y + 5, value, "ink", 20);
/** A painted cell for 1, a small dot for 0. */
export const paintMark = (value: number, x: number, y: number) =>
  value === 1 ? `<rect class="paint" x="${x - U / 2 + 1.5}" y="${y - U / 2 + 1.5}" width="${U - 3}" height="${U - 3}"/>` : dot(x, y);
export const dot = (x: number, y: number) => `<circle class="dot" cx="${x}" cy="${y}" r="3"/>`;
export const cross = (x: number, y: number, r = 5) => `<path class="cross" d="M${x - r} ${y - r}l${r * 2} ${r * 2}M${x + r} ${y - r}l${-r * 2} ${r * 2}"/>`;
