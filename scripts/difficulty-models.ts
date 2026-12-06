/**
 * Compares three models of how long a person takes, puzzle by puzzle, inside each chapter of
 * the ladder (Spearman rank correlation):
 *
 * - searchTime (src/game/search-time.ts): techniques tried cheapest first, giving up on one after
 *   looking through part of its places. The difficulty score uses this.
 * - humanEffort (src/game/effort.ts): the earlier formula.
 * - a random-scan agent written here: every look picks a technique by habit (cheaper ones more
 *   often, weight (1/cost)^BIAS) and a random place of it, and succeeds with (moves / places).
 *   No escalation at all, so it shares the places and costs with searchTime but not its shape.
 *
 *   npx tsx scripts/difficulty-models.ts
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { humanEffort } from "../src/game/effort.ts";
import { scanSpots, techniqueCounts, traceHuman, type HumanTrace } from "../src/game/human.ts";
import { DEFAULT_PARAMS, searchTime } from "../src/game/search-time.ts";
import type { Puzzle } from "../src/game/types.ts";

const data = resolve(import.meta.dirname, "../src/data");
const read = <T>(name: string) => JSON.parse(readFileSync(resolve(data, name), "utf8")) as T;
const puzzles = ["normal", "hard", "ultra"].flatMap((pack) => read<Puzzle[]>(`puzzles-${pack}.json`));
const ladder = read<{ id: string; chapter: string }[]>("ladder.json");

function agentTime(puzzle: Puzzle, trace: HumanTrace, bias: number): number {
  const spots = scanSpots(puzzle, trace);
  const counts = techniqueCounts(puzzle, trace);
  const look = DEFAULT_PARAMS.look;
  let sum = 0;
  spots.forEach((places, index) => {
    const moves = counts[index]!;
    const kinds = [
      { places: places.single, cost: look.single, moves: moves[0]! },
      { places: places.lock, cost: look.lock, moves: moves[1]! },
      { places: places.attack, cost: look.attack, moves: moves[2]! },
      ...[2, 3, 4, 5].map((k) => ({ places: places.count[k]!, cost: look.count(k), moves: moves[k + 1]! })),
    ].filter((kind) => kind.places > 0);
    const weights = kinds.map((kind) => (1 / kind.cost) ** bias);
    const total = weights.reduce((a, b) => a + b, 0);
    const cost = kinds.reduce((a, kind, i) => a + (weights[i]! / total) * kind.cost, 0);
    const rate = kinds.reduce((a, kind, i) => a + (weights[i]! / total) * Math.min(1, kind.moves / kind.places), 0);
    if (rate > 0) sum += cost / rate;
  });
  return sum;
}

function ranks(values: number[]): number[] {
  const order = values.map((value, index) => [value, index] as const).sort((a, b) => a[0] - b[0]);
  const out = new Array<number>(values.length);
  order.forEach(([, index], rank) => (out[index] = rank));
  return out;
}

function spearman(a: number[], b: number[]): number {
  const ra = ranks(a);
  const rb = ranks(b);
  let d = 0;
  for (let i = 0; i < a.length; i += 1) d += (ra[i]! - rb[i]!) ** 2;
  return 1 - (6 * d) / (a.length * (a.length ** 2 - 1));
}

const rows = ladder.map((entry) => {
  const puzzle = puzzles.find((item) => item.id === entry.id)!;
  const trace = traceHuman(puzzle, { trials: false });
  return { chapter: entry.chapter, search: searchTime(puzzle, trace), effort: humanEffort(puzzle, trace), agent1: agentTime(puzzle, trace, 1), agent2: agentTime(puzzle, trace, 2) };
});

console.log("| 章 | 問題数 | 探索時間〜humanEffort | エージェント(1)〜探索時間 | エージェント(1)〜humanEffort | エージェント(2)〜探索時間 | エージェント(2)〜humanEffort |");
console.log("| --- | --- | --- | --- | --- | --- | --- |");
for (const chapter of ["attack", "pair", "group", "all"]) {
  const inChapter = chapter === "all" ? rows : rows.filter((row) => row.chapter === chapter);
  const col = (key: "search" | "effort" | "agent1" | "agent2") => inChapter.map((row) => row[key]);
  const cell = (a: number[], b: number[]) => spearman(a, b).toFixed(2);
  console.log(`| ${chapter} | ${inChapter.length} | ${cell(col("search"), col("effort"))} | ${cell(col("agent1"), col("search"))} | ${cell(col("agent1"), col("effort"))} | ${cell(col("agent2"), col("search"))} | ${cell(col("agent2"), col("effort"))} |`);
}
