import type { Puzzle } from "./types.ts";

export type RegionPaint = {
  name: string;
  color: string;
};

type View = [number, number, number];
type Swatch = RegionPaint & { views: View[] };

/**
 * Eleven colors in a fixed order. A board of size N uses the first N,
 * so 6×6, 7×7, and 8×8 stay on the front of the list.
 * Neighboring regions are still placed by OKLab distance for normal vision
 * and for protanopia, deuteranopia, and tritanopia. The pairs below are
 * close enough that they are treated as the worst possible neighbors.
 */
export const REGION_PALETTE: readonly RegionPaint[] = [
  { name: "茶", color: "#ae704b" },
  { name: "水色", color: "#6dbce7" },
  { name: "黄緑", color: "#b0d995" },
  { name: "黄", color: "#e5bb4b" },
  { name: "ピンク", color: "#ec86b6" },
  { name: "紺", color: "#5c76b3" },
  { name: "ティール", color: "#4bb5b3" },
  { name: "オレンジ", color: "#ffab6d" },
  { name: "薄ピンク", color: "#fab4d0" },
  { name: "灰青", color: "#a9bfd7" },
  { name: "ライラック", color: "#c9b4e3" },
];

/** The letter shown for a color when the player turns on letters (A for the first color, and so on). */
export function regionLetter(color: string | undefined): string {
  const index = REGION_PALETTE.findIndex((paint) => paint.color === color);
  return index < 0 ? "" : String.fromCharCode(65 + index);
}

/** Black or white, whichever stands out more on the color, for the letter drawn on it. */
export function letterInk(color: string | undefined): string {
  if (!color || !/^#[0-9a-f]{6}$/i.test(color)) return "#1f1714";
  const channel = (at: number) => {
    const value = parseInt(color.slice(at, at + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const lum = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  const black = (lum + 0.05) / (0.0098 + 0.05); // #1f1714
  const white = 1.05 / (lum + 0.05);
  return white > black ? "#ffffff" : "#1f1714";
}

const KEPT_APART: readonly (readonly [string, string])[] = [
  ["#5c76b3", "#6dbce7"],
  ["#e5bb4b", "#ffab6d"],
  ["#b0d995", "#4bb5b3"],
];

const NEIGHBORS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

const PROTAN = [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998];
const DEUTAN = [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881];
const TRITAN = [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039];

const SWATCHES: readonly Swatch[] = REGION_PALETTE.map((paint) => ({ ...paint, views: viewsOf(paint.color) }));
const cache = new WeakMap<object, RegionPaint[]>();

/** One different color per region. Neighboring regions avoid the closest pairs. */
export function paintFor(puzzle: Pick<Puzzle, "size" | "regions">): RegionPaint[] {
  const cached = cache.get(puzzle.regions);
  if (cached) return cached;
  const count = puzzle.size;
  const swatches = SWATCHES.slice(0, count);
  const links = adjacency(puzzle.size, puzzle.regions);
  const byDegree = [...Array(count).keys()].sort((a, b) => (links[b]?.length ?? 0) - (links[a]?.length ?? 0) || a - b);
  let best = greedy(byDegree, links, swatches);
  let bestGap = gapOf(best, links, swatches);
  const plain = greedy([...Array(count).keys()], links, swatches);
  const plainGap = gapOf(plain, links, swatches);
  if (plainGap > bestGap) {
    best = plain;
    bestGap = plainGap;
  }
  improve(best, links, swatches);
  const paints = best.map((index) => {
    const swatch = swatches[index]!;
    return { name: swatch.name, color: swatch.color };
  });
  cache.set(puzzle.regions, paints);
  return paints;
}

/** Smallest OKLab gap between colors that share a side, across the four visions. */
export function adjacentPaintGap(puzzle: Pick<Puzzle, "size" | "regions">): number {
  const paints = paintFor(puzzle);
  const byColor = new Map(SWATCHES.map((swatch) => [swatch.color, swatch]));
  const links = adjacency(puzzle.size, puzzle.regions);
  let worst = Infinity;
  for (let id = 0; id < puzzle.size; id += 1) {
    const left = byColor.get(paints[id]!.color);
    if (!left) continue;
    for (const other of links[id] ?? []) {
      if (other < id) continue;
      const right = byColor.get(paints[other]!.color);
      if (!right) continue;
      worst = Math.min(worst, swatchGap(left, right));
    }
  }
  return worst;
}

function adjacency(size: number, regions: readonly number[]): number[][] {
  const sets = Array.from({ length: size }, () => new Set<number>());
  for (let index = 0; index < regions.length; index += 1) {
    const id = regions[index]!;
    const row = Math.floor(index / size);
    const col = index % size;
    for (const [dr, dc] of NEIGHBORS) {
      const rr = row + dr;
      const cc = col + dc;
      if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
      const other = regions[rr * size + cc]!;
      if (other !== id) sets[id]?.add(other);
    }
  }
  return sets.map((set) => [...set]);
}

function greedy(order: readonly number[], links: readonly number[][], swatches: readonly Swatch[]): number[] {
  const chosen = Array<number>(order.length).fill(-1);
  const used = new Set<number>();
  for (const region of order) {
    let pick = 0;
    let pickScore = -1;
    for (let color = 0; color < swatches.length; color += 1) {
      if (used.has(color)) continue;
      let score = Infinity;
      for (const neighbor of links[region] ?? []) {
        const theirs = chosen[neighbor] ?? -1;
        if (theirs < 0) continue;
        score = Math.min(score, swatchGap(swatches[color]!, swatches[theirs]!));
      }
      if (score === Infinity) {
        for (const usedColor of used) score = Math.min(score, swatchGap(swatches[color]!, swatches[usedColor]!));
      }
      if (score === Infinity) score = 1;
      if (score > pickScore) {
        pickScore = score;
        pick = color;
      }
    }
    chosen[region] = pick;
    used.add(pick);
  }
  return chosen;
}

function improve(chosen: number[], links: readonly number[][], swatches: readonly Swatch[]) {
  let baseline = gapOf(chosen, links, swatches);
  for (let pass = 0; pass < 8; pass += 1) {
    let changed = false;
    for (let left = 0; left < chosen.length; left += 1) {
      for (let right = left + 1; right < chosen.length; right += 1) {
        const swapLeft = chosen[left]!;
        const swapRight = chosen[right]!;
        chosen[left] = swapRight;
        chosen[right] = swapLeft;
        const after = gapOf(chosen, links, swatches);
        if (after > baseline + 1e-6) {
          baseline = after;
          changed = true;
        } else {
          chosen[left] = swapLeft;
          chosen[right] = swapRight;
        }
      }
    }
    if (!changed) break;
  }
}

function gapOf(chosen: readonly number[], links: readonly number[][], swatches: readonly Swatch[]): number {
  let worst = Infinity;
  for (let id = 0; id < chosen.length; id += 1) {
    for (const other of links[id] ?? []) {
      if (other < id) continue;
      worst = Math.min(worst, swatchGap(swatches[chosen[id]!]!, swatches[chosen[other]!]!));
    }
  }
  return worst;
}

function swatchGap(left: Swatch, right: Swatch): number {
  if (keptApart(left.color, right.color)) return 0;
  let worst = Infinity;
  for (let view = 0; view < left.views.length; view += 1) {
    worst = Math.min(worst, distance(left.views[view]!, right.views[view]!));
  }
  return worst;
}

function keptApart(left: string, right: string): boolean {
  return KEPT_APART.some((pair) => (pair[0] === left && pair[1] === right) || (pair[0] === right && pair[1] === left));
}

function viewsOf(color: string): View[] {
  const linear = [1, 3, 5].map((index) => linearChannel(parseInt(color.slice(index, index + 2), 16) / 255)) as View;
  return [oklab(linear), oklab(apply(PROTAN, linear)), oklab(apply(DEUTAN, linear)), oklab(apply(TRITAN, linear))];
}

function apply(matrix: readonly number[], rgb: View): View {
  return [
    matrix[0]! * rgb[0] + matrix[1]! * rgb[1] + matrix[2]! * rgb[2],
    matrix[3]! * rgb[0] + matrix[4]! * rgb[1] + matrix[5]! * rgb[2],
    matrix[6]! * rgb[0] + matrix[7]! * rgb[1] + matrix[8]! * rgb[2],
  ];
}

function oklab(rgb: View): View {
  const l = 0.4122214708 * rgb[0] + 0.5363325363 * rgb[1] + 0.0514459929 * rgb[2];
  const m = 0.2119034982 * rgb[0] + 0.6806995451 * rgb[1] + 0.1073969566 * rgb[2];
  const s = 0.0883024619 * rgb[0] + 0.2817188376 * rgb[1] + 0.6299787005 * rgb[2];
  const ll = Math.cbrt(Math.max(0, l));
  const mm = Math.cbrt(Math.max(0, m));
  const ss = Math.cbrt(Math.max(0, s));
  return [
    0.2104542553 * ll + 0.793617785 * mm - 0.0040720468 * ss,
    1.9779984951 * ll - 2.428592205 * mm + 0.4505937099 * ss,
    0.0259040371 * ll + 0.7827717662 * mm - 0.808675766 * ss,
  ];
}

function linearChannel(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function distance(left: View, right: View): number {
  return Math.hypot(left[0] - right[0], left[1] - right[1], left[2] - right[2]);
}
