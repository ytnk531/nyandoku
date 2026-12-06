import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { HUMAN_LABEL, summarizeHuman, traceHuman } from "../src/game/human.ts";
import type { Attempt } from "../src/playlog.ts";
import type { Puzzle } from "../src/game/types.ts";

// Usage: npx tsx scripts/playlog-report.ts <exported playlog.json>...
// Prints one row per puzzle: plays, clears, median clear time, hints, undos,
// lost lives, ratings, and the hardest human technique the puzzle needs.
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const files = process.argv.slice(2);
if (files.length === 0) {
  console.error("usage: npx tsx scripts/playlog-report.ts <playlog.json>...");
  process.exit(1);
}

const puzzles = new Map<string, Puzzle>();
for (const difficulty of ["normal", "hard", "ultra"]) {
  for (const puzzle of JSON.parse(readFileSync(resolve(root, `src/data/puzzles-${difficulty}.json`), "utf8")) as Puzzle[]) puzzles.set(puzzle.id, puzzle);
}

type Row = { attempts: number; clears: number; overs: number; times: number[]; hints: number; undos: number; lost: number; ratings: string[]; actions: number };
const rows = new Map<string, Row>();
for (const [fileIndex, file] of files.entries()) {
  const data = JSON.parse(readFileSync(file, "utf8")) as { attempts: Attempt[] };
  for (const attempt of data.attempts) {
    const key = attempt.puzzleId;
    const row = rows.get(key) ?? { attempts: 0, clears: 0, overs: 0, times: [], hints: 0, undos: 0, lost: 0, ratings: [], actions: 0 };
    const count = (code: string) => attempt.events.filter((event) => event[1] === code).length;
    row.attempts += 1;
    if (attempt.outcome === "clear") {
      row.clears += 1;
      if (attempt.clearMs !== undefined) row.times.push(attempt.clearMs);
    }
    if (attempt.outcome === "over") row.overs += 1;
    row.hints += count("h");
    row.undos += count("u");
    row.lost += count("l");
    row.actions += count("c") + count("x") + count("e");
    for (const event of attempt.events) if (event[1] === "a") row.ratings.push(`${String(event[2])}#${fileIndex + 1}`);
    rows.set(key, row);
  }
}

const median = (values: number[]) => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
};

console.log("| 問題 | 大きさ | 人の手筋 | 挑戦 | クリア | 煮干し切れ | クリア時間の中央 | ヒント | 戻し | 煮干し減り | 操作 | 評価 |");
console.log("| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |");
const order = [...rows.keys()].sort((a, b) => (puzzles.get(a)?.difficulty ?? "").localeCompare(puzzles.get(b)?.difficulty ?? "") || (puzzles.get(a)?.level ?? 0) - (puzzles.get(b)?.level ?? 0));
for (const id of order) {
  const row = rows.get(id)!;
  const puzzle = puzzles.get(id);
  const hardest = puzzle ? summarizeHuman(traceHuman(puzzle)).hardest : null;
  const time = median(row.times);
  console.log(
    `| ${id} | ${puzzle?.size ?? ""} | ${hardest ? HUMAN_LABEL[hardest] : "?"} | ${row.attempts} | ${row.clears} | ${row.overs} | ${time === null ? "" : `${Math.round(time / 1000)}秒`} | ${row.hints} | ${row.undos} | ${row.lost} | ${row.actions} | ${row.ratings.join(" ")} |`,
  );
}
