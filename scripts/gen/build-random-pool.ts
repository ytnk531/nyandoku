/**
 * The pool behind 「ランダム」 (src/game/random-pool.ts): boards built and scored here, shipped
 * with the app version, and handed out at random, turned and recoloured. A good board takes about
 * 20 s of search on a laptop (far longer on a phone), so nothing is generated on the device.
 *
 *   PART=0 PARTS=4 npx tsx scripts/gen/build-random-pool.ts make pair    # appends to .random-build/pair-0.jsonl
 *   npx tsx scripts/gen/build-random-pool.ts merge                      # writes src/data/random-pool.json
 *
 * make is resumable (it skips seeds already tried) and stops at COUNT boards per part or after
 * MINUTES. Every board needs the tier's key technique with climaxes, no trial, and ねこ心拍 fun at
 * least the tier's floor — the same measures the ladder is built with (human-score.ts).
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { canonicalKey } from "../../src/game/canonical.ts";
import { traceHuman } from "../../src/game/human.ts";
import { scoreHuman, specGap, type HumanSpec } from "../../src/game/human-score.ts";
import { decodePoolBoard, encodePoolBoard, RANDOM_TIERS, type PoolBoard, type RandomTier } from "../../src/game/random-pool.ts";
import type { Puzzle } from "../../src/game/types.ts";
import { craftPuzzle } from "./generators.ts";
import { climbHuman, legalLater } from "./human-climb.ts";

const root = resolve(import.meta.dirname, "../..");
const data = resolve(root, "src/data");
const work = resolve(root, ".random-build");

/** What each tier is built like: the early levels of the chapter it is named after. */
const BUILD: Record<RandomTier, { spec: HumanSpec; sizes: number[]; minRegion: number; difficulty: [number, number]; fun: number }> = {
  attack: { spec: { key: "attack", minKeyMoves: 2, minClimaxes: 1 }, sizes: [8, 9], minRegion: 4, difficulty: [37, 43], fun: 64 },
  pair: { spec: { key: "count-2", minKeyMoves: 2, minClimaxes: 1 }, sizes: [8, 9], minRegion: 4, difficulty: [49, 53], fun: 66 },
  group: { spec: { key: "count-n", minKeyMoves: 2, minClimaxes: 1 }, sizes: [9, 10], minRegion: 4, difficulty: [60, 66], fun: 62 },
};

const [command, which] = process.argv.slice(2);
if (command === "make" && RANDOM_TIERS.includes(which as RandomTier)) make(which as RandomTier);
else if (command === "merge") merge();
else {
  console.error(`usage: build-random-pool.ts make <${RANDOM_TIERS.join("|")}> | merge`);
  process.exit(1);
}

type Made = { seed: number; puzzle?: Puzzle; fun?: number; difficulty?: number };

function make(tier: RandomTier) {
  const part = Number(process.env.PART ?? 0);
  const parts = Number(process.env.PARTS ?? 1);
  const count = Number(process.env.COUNT ?? 100);
  const deadline = Date.now() + Number(process.env.MINUTES ?? 60) * 60_000;
  const build = BUILD[tier];
  mkdirSync(work, { recursive: true });
  const file = resolve(work, `${tier}-${part}.jsonl`);
  const lines = existsSync(file) ? (readFileSync(file, "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line)) as Made[]) : [];
  let made = lines.filter((line) => line.puzzle).length;
  let seed = lines.reduce((max, line) => Math.max(max, line.seed), part) + parts;
  // Seeds are spread so parts and tiers never share one.
  const base = { attack: 1_000_000, pair: 2_000_000, group: 3_000_000 }[tier];
  if (lines.length === 0) seed = base + part;
  let tried = 0;
  while (made < count && Date.now() < deadline) {
    const size = build.sizes[seed % build.sizes.length]!;
    const crafted = craftPuzzle({ difficulty: "hard", size, givens: 1, minRegion: build.minRegion, seed });
    tried += 1;
    if (crafted) {
      const climbed = climbHuman(crafted, build.spec, build.minRegion, seed, 200);
      const puzzle = climbed.puzzle;
      if (climbed.meets && legalLater(puzzle, build.minRegion)) {
        // Rescore with the full solver: the climb never searches trials, a shipped board must not need one.
        const scores = scoreHuman(puzzle, traceHuman(puzzle, { trials: false }));
        const [low, high] = build.difficulty;
        if (scores.solved && scores.trials === 0 && specGap(scores, build.spec) === 0 && scores.fun >= build.fun && scores.difficulty >= low && scores.difficulty <= high) {
          appendFileSync(file, `${JSON.stringify({ seed, puzzle, fun: scores.fun, difficulty: scores.difficulty })}\n`);
          made += 1;
          console.log(`${tier}#${part} ${made}/${count} seed ${seed} ${size}x${size} fun ${scores.fun} diff ${scores.difficulty} (tried ${tried})`);
          seed += parts;
          continue;
        }
      }
    }
    // Record misses only now and then, so a resumed run starts after them without a huge file.
    if (tried % 200 === 0) appendFileSync(file, `${JSON.stringify({ seed })}\n`);
    seed += parts;
  }
}

/**
 * Append-only: a saved draw names its board by its place in the tier's list (random-pool.ts
 * randomId), so boards already shipped keep their places and new ones go on the end.
 */
function merge() {
  const ladder = ["normal", "hard", "ultra"].flatMap((name) => JSON.parse(readFileSync(resolve(data, `puzzles-${name}.json`), "utf8")) as Puzzle[]);
  const seen = new Set(ladder.map((puzzle) => canonicalKey(puzzle)));
  const file = resolve(data, "random-pool.json");
  const shipped = (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {}) as Partial<Record<RandomTier, string[]>>;
  const pool: Record<string, string[]> = {};
  for (const tier of RANDOM_TIERS) {
    const kept = shipped[tier] ?? [];
    for (const code of kept) seen.add(canonicalKey(decodePoolBoard(code)));
    const boards: { board: PoolBoard; seed: number }[] = [];
    const files = existsSync(work) ? readdirSync(work).filter((name) => name.startsWith(`${tier}-`) && name.endsWith(".jsonl")) : [];
    for (const name of files.sort()) {
      for (const line of readFileSync(resolve(work, name), "utf8").trim().split("\n").filter(Boolean)) {
        const item = JSON.parse(line) as Made;
        if (!item.puzzle) continue;
        const key = canonicalKey(item.puzzle);
        if (seen.has(key)) continue;
        seen.add(key);
        boards.push({ board: { size: item.puzzle.size, regions: item.puzzle.regions, givens: item.puzzle.givens, solution: item.puzzle.solution }, seed: item.seed });
      }
    }
    boards.sort((a, b) => a.seed - b.seed);
    pool[tier] = [...kept, ...boards.map((item) => encodePoolBoard(item.board))];
    console.log(`${tier}: ${kept.length} kept + ${boards.length} new`);
  }
  writeFileSync(file, `${JSON.stringify(pool, null, 0).replace(/\],"/g, '],\n"')}\n`);
}
