/**
 * Real play from the opt-in anonymous counts (docs/stats.md) beside the play-time model.
 * `npx tsx scripts/stats-report.ts export.csv [more.csv]` takes GoatCounter CSV exports and prints,
 * per ladder step: how many started and cleared, where players stop, the median clear-time band
 * against predictSeconds, and a refit of predictSeconds' effort weight to the real times.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Chapter } from "../src/game/chapters.ts";
import { humanEffort } from "../src/game/human-score.ts";
import { traceHuman } from "../src/game/human.ts";
import { fmt, predictSeconds, SEC_PER_EFFORT } from "../src/game/playtime.ts";
import type { Puzzle } from "../src/game/types.ts";

export type StepCounts = { starts: number; clears: number; overs: number; hints: number; bands: Map<string, number> };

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

/** Event paths per ladder step, bots left out. Columns are found by name (GoatCounter export v2 starts with "2,Path"). */
export function countSteps(csv: string): Map<number, StepCounts> {
  const [header, ...rows] = parseCsv(csv);
  if (!header) return new Map();
  const col = (name: string) => header.findIndex((cell) => cell.trim().toLowerCase() === name.toLowerCase());
  const path = col("Path");
  const bot = col("Bot");
  if (path < 0) throw new Error("no Path column: is this a GoatCounter CSV export?");
  const steps = new Map<number, StepCounts>();
  for (const row of rows) {
    if (bot >= 0 && row[bot] && row[bot] !== "0") continue;
    const match = /^\/level\/(\d+)\/(start|clear|over|hint)(?:\/(.+))?$/.exec(row[path] ?? "");
    if (!match) continue;
    const step = Number(match[1]);
    const entry = steps.get(step) ?? { starts: 0, clears: 0, overs: 0, hints: 0, bands: new Map() };
    if (match[2] === "start") entry.starts += 1;
    else if (match[2] === "over") entry.overs += 1;
    else if (match[2] === "hint") entry.hints += 1;
    else {
      entry.clears += 1;
      if (match[3]) entry.bands.set(match[3], (entry.bands.get(match[3]) ?? 0) + 1);
    }
    steps.set(step, entry);
  }
  return steps;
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

/** Least squares for actual ≈ rest + w × effort, rest being the prediction without its effort term. Returns w. */
export function fitEffortWeight(points: { actual: number; rest: number; effort: number }[]): number | null {
  const usable = points.filter((p) => p.effort > 0);
  const num = usable.reduce((sum, p) => sum + p.effort * (p.actual - p.rest), 0);
  const den = usable.reduce((sum, p) => sum + p.effort * p.effort, 0);
  return den > 0 ? num / den : null;
}

function main(files: string[]) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const puzzles = new Map<string, Puzzle>();
  for (const pack of ["normal", "hard", "ultra"]) for (const p of JSON.parse(readFileSync(resolve(root, `src/data/puzzles-${pack}.json`), "utf8")) as Puzzle[]) puzzles.set(p.id, p);
  const ladder = JSON.parse(readFileSync(resolve(root, "src/data/ladder.json"), "utf8")) as { id: string; chapter: Chapter }[];
  const merged = new Map<number, StepCounts>();
  for (const file of files) {
    for (const [step, c] of countSteps(readFileSync(file, "utf8"))) {
      const into = merged.get(step) ?? { starts: 0, clears: 0, overs: 0, hints: 0, bands: new Map() };
      into.starts += c.starts;
      into.clears += c.clears;
      into.overs += c.overs;
      into.hints += c.hints;
      for (const [band, n] of c.bands) into.bands.set(band, (into.bands.get(band) ?? 0) + n);
      merged.set(step, into);
    }
  }
  const first = merged.get(1)?.starts ?? 0;
  const lines = ["| レベル | 問題 | 始めた | クリア | 煮干し切れ | ヒント | たどり着く | クリア時間（中央の幅） | 予測 | 実際÷予測 |", "| ---: | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: |"];
  const points: { actual: number; rest: number; effort: number }[] = [];
  for (const [index, { id }] of ladder.entries()) {
    const step = index + 1;
    const c = merged.get(step);
    if (!c) continue;
    const puzzle = puzzles.get(id)!;
    const trace = traceHuman(puzzle);
    const predicted = predictSeconds(puzzle, trace);
    const effort = humanEffort(puzzle, trace);
    const band = medianBand(c.bands);
    const actual = band ? bandSeconds(band) : null;
    if (actual !== null && c.clears >= 5) points.push({ actual, rest: predicted - effort * SEC_PER_EFFORT, effort });
    const reach = first > 0 ? `${Math.round((c.starts / first) * 100)}%` : "-";
    lines.push(`| ${step} | ${id} | ${c.starts} | ${c.clears} | ${c.overs} | ${c.hints} | ${reach} | ${band ?? "-"} | ${fmt(predicted)} | ${actual ? (actual / predicted).toFixed(2) : "-"} |`);
  }
  console.log("# 実際の遊び方（同意制の匿名集計）\n");
  console.log(lines.join("\n"));
  const weight = fitEffortWeight(points);
  console.log(`\n探す量1あたりの秒数: 今 ${SEC_PER_EFFORT}、実測に合わせると ${weight === null ? "-（クリア5件以上のレベルが足りない）" : weight.toFixed(1)}（クリア5件以上の ${points.length} レベルから）`);
  console.log("ステップ番号はその時点の並び（src/data/ladder.json）で読む。並べ替えた日をまたぐ書き出しは分けて渡す。");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
