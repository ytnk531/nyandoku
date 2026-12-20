/**
 * Which boards real players took long on, and what their solve paths have in common.
 * `npx tsx scripts/slow-boards.ts <clears.txt> <slow.txt>`: clears.txt is the compact per-board clear-time
 * list read from GoatCounter ("step.key:band x count,..."), slow.txt the ≥5 min clears checked per
 * board for the device OS ("key band os count"). Android clears are left out (outliers: their timers
 * keep running in the background). Prints one row per known board with real minutes and features.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { boardKey } from "../src/game/board-key.ts";
import { canonicalKey, shortHash } from "../src/game/canonical.ts";
import { HUMAN_TIER, traceHuman, wrongGuesses, type HumanTrace } from "../src/game/human.ts";
import { scoreHuman } from "../src/game/human-score.ts";
import { huntSearchTimes, moveSearchTimes } from "../src/game/search-time.ts";
import { humanEffort } from "../src/game/effort.ts";
import { experienceOf } from "../src/game/experience.ts";
import { countSolutions } from "../src/game/solver.ts";
import type { Puzzle } from "../src/game/types.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const json = <T>(file: string) => JSON.parse(readFileSync(resolve(root, "src/data", file), "utf8")) as T;

export const BAND_MIN: Record<string, number> = { "0-1": 0.5, "1-2": 1.5, "2-3": 2.5, "3-5": 4, "5-7": 6, "7-10": 8.5, "10-15": 12.5, "15-20": 17.5, "20-30": 25, "30-40": 35, "40+": 45 };

export type Board = { key: string; id: string; current: boolean; puzzle: Puzzle };

/** Every board a stats key can name: current packs, 番外, and boards replaced since (puzzle-aliases keys). */
export function boardsByKey(): Map<string, Board> {
  const out = new Map<string, Board>();
  const packs: Puzzle[] = [];
  for (const file of ["puzzles-normal.json", "puzzles-hard.json", "puzzles-ultra.json", "puzzles-extra.json", "puzzles-extra-2.json", "puzzles-extra-3.json"]) packs.push(...json<Puzzle[]>(file));
  const index = new Map([...json<{ id: string; hash: string }[]>("catalog-index.json")].map((e) => [e.id, e.hash]));
  for (const puzzle of packs) {
    const canon = canonicalKey(puzzle);
    const hashes = [index.get(puzzle.id), canon, shortHash(canon), puzzle.id].filter((h): h is string => !!h);
    for (const hash of hashes) out.set(boardKey(hash), { key: boardKey(hash), id: puzzle.id, current: true, puzzle });
  }
  const aliases = json<Record<string, string>>("puzzle-aliases.json");
  const idByHash = new Map([...index].map(([id, hash]) => [hash, id]));
  for (const [old, now] of Object.entries(aliases)) {
    const key = boardKey(old);
    if (out.has(key)) continue;
    const decoded = decode(old);
    if (!decoded) continue;
    out.set(key, { key, id: `${idByHash.get(now) ?? "?"}(old)`, current: false, puzzle: { ...decoded, id: `${idByHash.get(now) ?? "old"}-old` } as Puzzle });
  }
  return out;
}

function decode(canon: string): Omit<Puzzle, "id"> | null {
  const [r, g] = canon.split("#");
  if (!r) return null;
  const regions = r.split(",").map(Number);
  const size = Math.round(Math.sqrt(regions.length));
  const givens = g ? g.split(",").filter((s) => s !== "").map(Number) : [];
  const solved = countSolutions(size, regions, givens, 1);
  if (!solved.solution) return null;
  return { difficulty: "normal", level: 0, size, regions, givens, solution: solved.solution } as Omit<Puzzle, "id">;
}

export type Features = Record<string, number | string>;

/** Solve-path features for one board, from the human-order solver (no trials). */
export function featuresOf(puzzle: Puzzle): Features {
  const trace: HumanTrace = traceHuman(puzzle, { trials: false });
  const scores = scoreHuman(puzzle, trace);
  const moves = trace.moves.filter((m) => m.technique !== "memo");
  const times = moveSearchTimes(puzzle, trace).filter((_, i) => trace.moves[i]!.technique !== "memo");
  const hunts = huntSearchTimes(puzzle, trace);
  const total = times.reduce((a, b) => a + b, 0);
  const tiers = moves.map((m) => HUMAN_TIER[m.technique]);
  const hard = moves.filter((m) => HUMAN_TIER[m.technique] >= 3);
  // Pelánek's "dependency": how many easy-enough moves are open at each step (few = a narrow path).
  const firstK = moves.slice(0, 25);
  const meanOptions = firstK.reduce((a, m) => a + m.options, 0) / Math.max(1, firstK.length);
  const onlyHard = hard.filter((m) => m.options === 1).length;
  // Hunts in which the cat needed reasoning (≥ attack) at the moment nothing easier was open.
  const sortedHunts = [...hunts].sort((a, b) => b - a);
  const exp = experienceOf(puzzle, trace);
  const cats = puzzle.size - puzzle.givens.length;
  // Dry stretches: consecutive moves without a cat, measured in moves.
  let dry = 0;
  let longestDry = 0;
  let marksBeforeFirstCat = -1;
  let markCount = 0;
  for (const m of moves) {
    if (m.cats.length === 0) {
      dry += 1;
      markCount += m.marks.length;
    } else {
      if (marksBeforeFirstCat < 0) marksBeforeFirstCat = markCount;
      dry = 0;
    }
    longestDry = Math.max(longestDry, dry);
  }
  // Board look: how ragged and uneven the colors are (a person reads shapes, the solver does not).
  const n = puzzle.size;
  const area = new Map<number, number>();
  let edges = 0;
  for (let i = 0; i < n * n; i += 1) {
    const r = puzzle.regions[i]!;
    area.set(r, (area.get(r) ?? 0) + 1);
    if (i % n < n - 1 && puzzle.regions[i + 1] !== r) edges += 1;
    if (i + n < n * n && puzzle.regions[i + n] !== r) edges += 1;
  }
  const areas = [...area.values()];
  const firstHunt = hunts[0] ?? 0;
  const laterMax = Math.max(0, ...hunts.slice(1));
  return {
    size: puzzle.size,
    borderPerCell: round(edges / (n * n)),
    maxArea: round(Math.max(...areas) / (n * n)),
    minArea: Math.min(...areas),
    laterWall: round(laterMax),
    laterShare: round(laterMax / Math.max(1e-9, firstHunt + laterMax)),
    firstHunt: round(firstHunt),
    ...(() => { const g = wrongGuesses(puzzle, trace); return { slowGuess: round(g.slow / Math.max(1, g.checkpoints)), slowGuessShare: round(g.slow / Math.max(1, g.wrong)), tempting: round(g.tempting / Math.max(1, g.checkpoints)), maxSlowShare: round(g.maxSlowShare) }; })(),
    cats,
    tech: scores.key ?? "-",
    solved: trace.solved ? 1 : 0,
    search: round(scores.search),
    effort: round(humanEffort(puzzle, trace)),
    fun: scores.fun,
    huntMax: round(sortedHunts[0] ?? 0),
    hunt2: round(sortedHunts[1] ?? 0),
    huntShare: round((sortedHunts[0] ?? 0) / Math.max(1e-9, total)),
    hardMoves: hard.length,
    onlyHard,
    maxTier: Math.max(0, ...tiers),
    count3: moves.filter((m) => m.technique === "count-n").length,
    count2: moves.filter((m) => m.technique === "count-2").length,
    attacks: moves.filter((m) => m.technique === "attack").length,
    widest: Math.max(0, ...moves.map((m) => m.span ?? 0)),
    meanOptions: round(meanOptions),
    longestDry,
    hookMarks: marksBeforeFirstCat,
    longestHuntKey: round(exp.longestHunt),
    climaxes: scores.climaxes,
    bottlenecks: scores.bottlenecks,
    moves: moves.length,
  };
}

function round(x: number): number {
  return Math.round(x * 100) / 100;
}

export function readClears(clearsFile: string, slowFile: string): Map<string, { step: number; minutes: number[]; android: number }> {
  const out = new Map<string, { step: number; minutes: number[]; android: number }>();
  const slow = readFileSync(slowFile, "utf8").split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.trim().split(/\s+/));
  const slowBand = (band: string) => BAND_MIN[band]! >= 6;
  for (const token of readFileSync(clearsFile, "utf8").trim().split(/\s+/)) {
    const m = token.match(/^(\d+)\.(\w+):(.*)$/);
    if (!m) continue;
    const [, step, key, rest] = m;
    const entry = out.get(key!) ?? { step: Number(step), minutes: [], android: 0 };
    for (const part of rest!.split(",")) {
      const [band, n] = part.replace("~", "-").replace(/^40$/, "40+").split("x");
      const b = band === "40" ? "40+" : band!;
      if (slowBand(b)) continue; // taken from slow.txt with the OS
      for (let i = 0; i < Number(n); i += 1) entry.minutes.push(BAND_MIN[b]!);
    }
    out.set(key!, entry);
  }
  for (const [key, band, os, n] of slow) {
    const entry = out.get(key!) ?? { step: 0, minutes: [], android: 0 };
    if (os === "android") entry.android += Number(n);
    else for (let i = 0; i < Number(n); i += 1) entry.minutes.push(BAND_MIN[band!]!);
    out.set(key!, entry);
  }
  return out;
}

function main([clearsFile, slowFile]: string[]) {
  const boards = boardsByKey();
  const clears = readClears(clearsFile!, slowFile!);
  const rows: string[] = [];
  let header: string[] | null = null;
  const unknown: string[] = [];
  for (const [key, c] of [...clears.entries()].sort((a, b) => a[1].step - b[1].step)) {
    const board = boards.get(key);
    if (!board) {
      unknown.push(key);
      continue;
    }
    if (c.minutes.length === 0) continue;
    const sorted = [...c.minutes].sort((a, b) => a - b);
    const median = sorted[Math.floor((sorted.length - 1) / 2)]!;
    const f = featuresOf(board.puzzle);
    const row = { step: c.step, key, id: board.id, n: c.minutes.length, android: c.android, median, max: sorted[sorted.length - 1]!, ...f };
    header ??= Object.keys(row);
    rows.push(Object.values(row).join("\t"));
  }
  console.log(header!.join("\t"));
  console.log(rows.join("\n"));
  console.error(`unknown keys: ${unknown.length} ${unknown.slice(0, 20).join(" ")}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
