/**
 * Checks the difficulty models against real play: for each right cat in an exported play log,
 * the seconds since the previous right cat against what the model says the hunt for the next
 * cat takes from the cats on the board at that moment.
 *
 *   npx tsx scripts/playlog-fit.ts <playlog.json>...
 *
 * Gaps with a hint, a lost life, or a return to the page (time away) are left out. Attempts on a
 * board that has been rebuilt since (its hash no longer matches) are skipped. Prints the rank
 * correlation of gap with searchTime and with humanEffort, and seconds per search unit.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { canonicalKey } from "../src/game/canonical.ts";
import { humanEffort } from "../src/game/effort.ts";
import { traceHuman, type HumanTrace } from "../src/game/human.ts";
import { searchTime } from "../src/game/search-time.ts";
import type { Puzzle } from "../src/game/types.ts";
import type { Attempt } from "../src/playlog.ts";

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error("usage: npx tsx scripts/playlog-fit.ts <playlog.json>...");
  process.exit(1);
}

const data = resolve(import.meta.dirname, "../src/data");
const puzzles = new Map<string, Puzzle>();
for (const pack of ["normal", "hard", "ultra"]) {
  for (const puzzle of JSON.parse(readFileSync(resolve(data, `puzzles-${pack}.json`), "utf8")) as Puzzle[]) puzzles.set(puzzle.id, puzzle);
}

/** The model's hunt from a board with these cats to its next cat. */
export function huntToNextCat(puzzle: Puzzle, cats: readonly number[]): { search: number; effort: number } | null {
  const from = { ...puzzle, givens: [...cats] };
  const trace = traceHuman(from, { trials: false });
  const end = trace.moves.findIndex((move) => move.cats.length > 0);
  if (end < 0) return null;
  const until: HumanTrace = { moves: trace.moves.slice(0, end + 1), solved: false, stuck: false };
  return { search: searchTime(from, until), effort: humanEffort(from, until) };
}

type Gap = { id: string; seconds: number; search: number; effort: number };
const gaps: Gap[] = [];
let skipped = 0;
for (const file of files) {
  const log = JSON.parse(readFileSync(file, "utf8")) as { attempts: Attempt[] };
  for (const attempt of log.attempts) {
    const puzzle = puzzles.get(attempt.puzzleId);
    if (!puzzle || canonicalKey(puzzle) !== attempt.stableId) {
      skipped += 1;
      continue;
    }
    const right = (cell: number) => puzzle.solution[Math.floor(cell / puzzle.size)] === cell % puzzle.size;
    const cats = new Set(puzzle.givens);
    let last = 0;
    let spoiled = false;
    for (const [ms, code, detail] of attempt.events) {
      if (code === "h" || code === "l" || code === "o") spoiled = true;
      if (code !== "c" || typeof detail !== "number" || !right(detail) || cats.has(detail)) continue;
      const hunt = huntToNextCat(puzzle, [...cats]);
      if (!spoiled && hunt && ms > last) gaps.push({ id: puzzle.id, seconds: (ms - last) / 1000, ...hunt });
      cats.add(detail);
      last = ms;
      spoiled = false;
    }
  }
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

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

console.log(`cats: ${gaps.length} (attempts skipped as rebuilt or unknown: ${skipped})`);
if (gaps.length >= 3) {
  const seconds = gaps.map((gap) => gap.seconds);
  console.log(`rank correlation with searchTime: ${spearman(seconds, gaps.map((gap) => gap.search)).toFixed(2)}`);
  console.log(`rank correlation with humanEffort: ${spearman(seconds, gaps.map((gap) => gap.effort)).toFixed(2)}`);
  console.log(`seconds per search unit (median): ${median(gaps.filter((gap) => gap.search > 0).map((gap) => gap.seconds / gap.search)).toFixed(2)}`);
}
