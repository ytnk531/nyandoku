/**
 * Real play from the opt-in anonymous counts (docs/stats.md) beside the play-time model.
 * `npx tsx scripts/stats-report.ts export.csv [more.csv]` takes GoatCounter CSV exports and prints,
 * per board (the key in the path, so a reordered ladder does not mix boards): how many started and
 * cleared, where players stop, and the median clear-time band against predictSeconds. Then it fits
 * seconds ≈ a·X + b·cats + c·size² for X = searchTime and X = humanEffort, to see which difficulty
 * measure explains real solve times better.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { humanEffort } from "../src/game/human-score.ts";
import { traceHuman } from "../src/game/human.ts";
import { fmt, predictSeconds } from "../src/game/playtime.ts";
import { huntSearchTimes, searchTime } from "../src/game/search-time.ts";
import { boardKey } from "../src/game/board-key.ts";
import type { Puzzle } from "../src/game/types.ts";

export type StepCounts = { step: number; starts: number; clears: number; overs: number; hints: number; bands: Map<string, number>; stalls: Map<string, number>; ratings: { good: number; ok: number; bad: number } };

/** RFC 4180 rows: quoted fields may hold commas, quotes ("") and newlines. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell !== ""));
}

/** Event paths per board, bots left out: keyed by the board key, or by "step-N" for paths without one. Columns are found by name (GoatCounter export v2 starts with "2,Path"). */
export function countSteps(csv: string): Map<string, StepCounts> {
  const [header, ...rows] = parseCsv(csv);
  if (!header) return new Map();
  const col = (name: string) => header.findIndex((cell) => cell.trim().toLowerCase() === name.toLowerCase());
  const path = col("Path");
  const bot = col("Bot");
  if (path < 0) throw new Error("no Path column: is this a GoatCounter CSV export?");
  const boards = new Map<string, StepCounts>();
  for (const row of rows) {
    if (bot >= 0 && row[bot] && row[bot] !== "0") continue;
    const match = /^\/level\/(\d+)(?:\/([0-9a-z]{6}))?\/(start|clear|over|hint|stall|rate)(?:\/(.+))?$/.exec(row[path] ?? "");
    if (!match) continue;
    const step = Number(match[1]);
    const id = match[2] ?? `step-${step}`;
    const entry = boards.get(id) ?? { step, starts: 0, clears: 0, overs: 0, hints: 0, bands: new Map(), stalls: new Map(), ratings: { good: 0, ok: 0, bad: 0 } };
    if (match[3] === "start") entry.starts += 1;
    else if (match[3] === "over") entry.overs += 1;
    else if (match[3] === "hint") entry.hints += 1;
    else if (match[3] === "rate") {
      if (match[4] === "good" || match[4] === "ok" || match[4] === "bad") entry.ratings[match[4]] += 1;
    } else if (match[3] === "stall") {
      if (match[4]) entry.stalls.set(match[4], (entry.stalls.get(match[4]) ?? 0) + 1);
    } else {
      entry.clears += 1;
      if (match[4]) entry.bands.set(match[4], (entry.bands.get(match[4]) ?? 0) + 1);
    }
    boards.set(id, entry);
  }
  return boards;
}

/** Seconds at the middle of a band like "3-5m" (40m+ counts as 50 minutes). */
export function bandSeconds(band: string): number | null {
  if (band === "40m+") return 50 * 60;
  const match = /^(\d+)-(\d+)m$/.exec(band);
  return match ? ((Number(match[1]) + Number(match[2])) / 2) * 60 : null;
}

/** The band that holds the middle clear. */
export function medianBand(bands: Map<string, number>): string | null {
  const ordered = [...bands.entries()].filter(([band]) => bandSeconds(band) !== null).sort((a, b) => bandSeconds(a[0])! - bandSeconds(b[0])!);
  const total = ordered.reduce((sum, [, n]) => sum + n, 0);
  let seen = 0;
  for (const [band, n] of ordered) {
    seen += n;
    if (seen * 2 >= total) return band;
  }
  return null;
}

/** Least squares y ≈ Σ coef_j·x_j (no intercept), by the normal equations. Null when the points do not pin the coefficients down. */
export function leastSquares(xs: number[][], ys: number[]): number[] | null {
  const n = xs[0]?.length ?? 0;
  if (n === 0 || xs.length < n) return null;
  const a = Array.from({ length: n }, (_, i) => [...Array.from({ length: n }, (_, j) => xs.reduce((sum, x) => sum + x[i]! * x[j]!, 0)), xs.reduce((sum, x, k) => sum + x[i]! * ys[k]!, 0)]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) if (Math.abs(a[row]![col]!) > Math.abs(a[pivot]![col]!)) pivot = row;
    if (Math.abs(a[pivot]![col]!) < 1e-9) return null;
    [a[col], a[pivot]] = [a[pivot]!, a[col]!];
    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const f = a[row]![col]! / a[col]![col]!;
      for (let k = col; k <= n; k += 1) a[row]![k]! -= f * a[col]![k]!;
    }
  }
  return a.map((row, i) => row[n]! / row[i]!);
}

/** Root mean square of log(actual / fitted): how far off, as a ratio, a model typically is. */
export function logError(actual: number[], fitted: number[]): number {
  const errs = actual.map((y, i) => Math.log(Math.max(1, y) / Math.max(1, fitted[i]!)) ** 2);
  return Math.sqrt(errs.reduce((a, b) => a + b, 0) / Math.max(1, errs.length));
}

function main(files: string[]) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const puzzles = new Map<string, Puzzle>();
  for (const pack of ["normal", "hard", "ultra"]) for (const p of JSON.parse(readFileSync(resolve(root, `src/data/puzzles-${pack}.json`), "utf8")) as Puzzle[]) puzzles.set(p.id, p);
  const scores = JSON.parse(readFileSync(resolve(root, "src/data/level-scores.json"), "utf8")) as Record<string, { fun?: number }>;
  const ladder = JSON.parse(readFileSync(resolve(root, "src/data/ladder.json"), "utf8")) as { id: string }[];
  const catalog = JSON.parse(readFileSync(resolve(root, "src/data/catalog-index.json"), "utf8")) as { id: string; hash: string }[];
  const idByKey = new Map(catalog.map((meta) => [boardKey(meta.hash), meta.id]));
  const merged = new Map<string, StepCounts>();
  for (const file of files) {
    for (const [key, c] of countSteps(readFileSync(file, "utf8"))) {
      const into = merged.get(key) ?? { step: c.step, starts: 0, clears: 0, overs: 0, hints: 0, bands: new Map(), stalls: new Map(), ratings: { good: 0, ok: 0, bad: 0 } };
      into.starts += c.starts;
      into.clears += c.clears;
      into.overs += c.overs;
      into.hints += c.hints;
      for (const [band, n] of c.bands) into.bands.set(band, (into.bands.get(band) ?? 0) + n);
      for (const [band, n] of c.stalls) into.stalls.set(band, (into.stalls.get(band) ?? 0) + n);
      for (const kind of ["good", "ok", "bad"] as const) into.ratings[kind] += c.ratings[kind];
      merged.set(key, into);
    }
  }
  const firstStarts = Math.max(0, ...[...merged.values()].filter((c) => c.step === 1).map((c) => c.starts));
  const lines = ["| レベル（当時） | 問題 | 始めた | クリア | 煮干し切れ | ヒント | たどり着く | クリア時間（中央の幅） | 予測 | 実際÷予測 |", "| ---: | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: |"];
  const fit: { actual: number; search: number; effort: number; cats: number; cells: number; id: string }[] = [];
  const stalls: { id: string; seconds: number; peak: number; total: number }[] = [];
  const rated: { id: string; liking: number; fun: number }[] = [];
  const unknown: string[] = [];
  for (const [key, c] of [...merged.entries()].sort((a, b) => a[1].step - b[1].step)) {
    const id = key.startsWith("step-") ? ladder[c.step - 1]?.id : idByKey.get(key);
    const puzzle = id ? puzzles.get(id) : undefined;
    if (!puzzle) {
      unknown.push(`${key}（レベル${c.step}、始めた${c.starts}）`);
      continue;
    }
    const trace = traceHuman(puzzle);
    const predicted = predictSeconds(puzzle, trace);
    const band = medianBand(c.bands);
    const actual = band ? bandSeconds(band) : null;
    if (actual !== null && c.clears >= 5) {
      fit.push({ id: puzzle.id, actual, search: searchTime(puzzle, trace), effort: humanEffort(puzzle, trace), cats: puzzle.size - puzzle.givens.length, cells: puzzle.size * puzzle.size });
    }
    const stallBand = medianBand(c.stalls);
    const stallSeconds = stallBand ? bandSeconds(stallBand) : null;
    if (stallSeconds !== null && sum(c.stalls) >= 5) {
      const reasoned = traceHuman(puzzle, { trials: false });
      stalls.push({ id: puzzle.id, seconds: stallSeconds, peak: Math.max(0, ...huntSearchTimes(puzzle, reasoned)), total: searchTime(puzzle, reasoned) });
    }
    const votes = c.ratings.good + c.ratings.ok + c.ratings.bad;
    const fun = scores[puzzle.id]?.fun;
    if (votes >= 5 && fun !== undefined) rated.push({ id: puzzle.id, liking: likingOf(c.ratings), fun });
    const reach = firstStarts > 0 ? `${Math.round((c.starts / firstStarts) * 100)}%` : "-";
    lines.push(`| ${c.step} | ${puzzle.id} | ${c.starts} | ${c.clears} | ${c.overs} | ${c.hints} | ${reach} | ${band ?? "-"} | ${fmt(predicted)} | ${actual ? (actual / predicted).toFixed(2) : "-"} |`);
  }
  console.log("# 実際の遊び方（同意制の匿名集計）\n");
  console.log(lines.join("\n"));
  if (unknown.length > 0) console.log(`\n今の盤に無いもの（作り直し前の盤など）: ${unknown.join("、")}`);
  console.log(`\n## 難しさの尺度の当てはめ（クリア5件以上の ${fit.length} 面）\n`);
  console.log("秒 ≈ a·尺度 + b·置くねこの数 + c·マスの数。誤差は log(実際÷当てはめ) の二乗平均の平方根で、0.3 ならおよそ1.35倍ずれる。\n");
  console.log("| 尺度 | a | b | c | 誤差 |");
  console.log("| --- | ---: | ---: | ---: | ---: |");
  const ys = fit.map((p) => p.actual);
  for (const [label, pick] of [["searchTime", (p: (typeof fit)[number]) => p.search], ["humanEffort", (p: (typeof fit)[number]) => p.effort]] as const) {
    const coef = leastSquares(fit.map((p) => [pick(p), p.cats, p.cells]), ys);
    if (!coef) {
      console.log(`| ${label} | - | - | - | -（面が足りない） |`);
      continue;
    }
    const fitted = fit.map((p) => coef[0]! * pick(p) + coef[1]! * p.cats + coef[2]! * p.cells);
    console.log(`| ${label} | ${coef[0]!.toFixed(2)} | ${coef[1]!.toFixed(1)} | ${coef[2]!.toFixed(2)} | ${logError(ys, fitted).toFixed(2)} |`);
  }
  console.log("\n誤差の小さい尺度が、実際の解く時間をよく説明している。");
  console.log(`\n## いちばん長く手が止まった時間（stall、5件以上の ${stalls.length} 面）\n`);
  console.log("中央の幅の秒と、モデルのいちばん長い探し（huntSearchTimes の最大）・1面全体の探索時間との順位相関。いちばん長い探しの方が高ければ、難しさの並べ方に山場の探しを入れる根拠になる。\n");
  if (stalls.length >= 3) {
    const seconds = stalls.map((s) => s.seconds);
    console.log(`- いちばん長い探しとの順位相関: ${spearman(seconds, stalls.map((s) => s.peak)).toFixed(2)}`);
    console.log(`- 1面全体の探索時間との順位相関: ${spearman(seconds, stalls.map((s) => s.total)).toFixed(2)}`);
    const perUnit = stalls.filter((s) => s.peak > 0).map((s) => s.seconds / s.peak).sort((a, b) => a - b);
    console.log(`- 探索時間1あたりの秒（中央）: ${(perUnit[Math.floor(perUnit.length / 2)] ?? 0).toFixed(1)}（src/game/stuck.ts の NUDGE_MS_PER_SEARCH の見直しに使う）`);
  } else console.log("- 面が足りない");
  console.log(`\n## 評価と楽しさの点数（評価5件以上の ${rated.length} 面）\n`);
  console.log("好かれ方 = (GOOD − BAD) ÷ 評価の数。楽しさの点数（level-scores.json の fun、ねこ心拍）との順位相関。低ければ、ねこ心拍の係数（緊張の単位・がまん・ピークエンドの重み）を見直す。\n");
  if (rated.length >= 3) {
    console.log(`- ねこ心拍との順位相関: ${spearman(rated.map((r) => r.liking), rated.map((r) => r.fun)).toFixed(2)}`);
    const worst = [...rated].sort((a, b) => a.liking - b.liking).slice(0, 5);
    console.log(`- いちばん好かれていない面: ${worst.map((r) => `${r.id}（${r.liking.toFixed(2)}、楽しさ ${r.fun}）`).join("、")}`);
  } else console.log("- 面が足りない");
}

export function likingOf(ratings: { good: number; ok: number; bad: number }): number {
  const votes = ratings.good + ratings.ok + ratings.bad;
  return votes === 0 ? 0 : (ratings.good - ratings.bad) / votes;
}

function sum(bands: Map<string, number>): number {
  return [...bands.values()].reduce((a, b) => a + b, 0);
}

/** Spearman rank correlation (ties broken by order). */
export function spearman(a: number[], b: number[]): number {
  const ranks = (values: number[]) => {
    const out = new Array<number>(values.length);
    values.map((value, index) => [value, index] as const).sort((x, y) => x[0] - y[0]).forEach(([, index], rank) => (out[index] = rank));
    return out;
  };
  const ra = ranks(a);
  const rb = ranks(b);
  let d = 0;
  for (let i = 0; i < a.length; i += 1) d += (ra[i]! - rb[i]!) ** 2;
  return 1 - (6 * d) / (a.length * (a.length ** 2 - 1));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
