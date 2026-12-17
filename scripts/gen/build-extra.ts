/**
 * The 番外 chapter: batches of 100 boards (toward 1000 puzzles in all, the player 2026-12-17) with the feel of the start of 中級 (the player,
 * 2026-12-17: 「中級の序盤が解きごたえがあってよかった」). Each board is 8×8–10×10, built
 * around 2色の数え上げ (count-2) used at least twice with a climax, no trial, the older tier
 * "contra", ねこ心拍 fun at least FUN_MIN, and a simulated search time inside the band the
 * first ~25 levels of 中級 cover (search-time.ts).
 *
 * The boards go in the normal pack as normal-201… (ids no catalog has used, so no old save
 * has a clear or a board under them) and on the ladder after 上級 (ladder-order.ts EXTRA_FROM).
 * Their list entry (size, difficulty, fun) goes in src/data/extra-index.json (extra-index.ts),
 * not in catalog-index / ladder / level-scores, so the entry chunk stays small.
 *
 *   PART=0 MINUTES=40 npx tsx scripts/gen/build-extra.ts make   # one of 4 workers, resumable
 *   COUNT=100 npx tsx scripts/gen/build-extra.ts apply   # appends a batch of COUNT spread over search
 *   npx tsx scripts/build-ladder.ts
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { canonicalKey } from "../../src/game/canonical.ts";
import { scorePuzzle } from "../../src/game/evaluate.ts";
import { EXTRA_SPEC, scoreHuman } from "../../src/game/human-score.ts";
import { encodeExtra } from "../../src/game/extra-index.ts";
import { EXTRA2_FROM } from "../../src/game/chapters.ts";
import { EXTRA_FROM } from "../../src/game/ladder-order.ts";
import { decodePoolBoard } from "../../src/game/random-pool.ts";
import { mulberry32 } from "../../src/game/rng.ts";
import type { Difficulty, Puzzle } from "../../src/game/types.ts";
import { craftPuzzle } from "./generators.ts";
import { climbHuman, legalLater } from "./human-climb.ts";

const root = resolve(import.meta.dirname, "../..");
const data = resolve(root, "src/data");
const work = resolve(root, ".extra-build");

/** What the first 25 levels of 中級 look like (pair chapter, search 44–88, fun 62–81); EXTRA_SPEC in human-score.ts. */
export const SEARCH_MIN = 42;
export const SEARCH_MAX = 92;
export const FUN_MIN = 66;

type Candidate = { puzzle: Puzzle; fun: number; search: number; keyMoves: number; climaxes: number; difficulty: number };

const command = process.argv[2];
if (command === "make") make();
else if (command === "apply") apply();
else {
  console.error("usage: build-extra.ts make | apply");
  process.exit(1);
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

/** Every board any catalog, legacy pack or alias has ever named: a new board must be none of them. */
function takenKeys(): Set<string> {
  const taken = new Set<string>();
  for (const name of ["catalog-index", "catalog-v3", "catalog-v4", "catalog-v5"]) {
    for (const meta of readJson<{ hash: string }[]>(resolve(data, `${name}.json`))) taken.add(meta.hash);
  }
  for (const [from, to] of Object.entries(readJson<Record<string, string>>(resolve(data, "puzzle-aliases.json")))) {
    taken.add(from);
    taken.add(to);
  }
  for (const pack of ["normal", "hard", "ultra", "extra", "extra-2"]) {
    for (const puzzle of readJson<Puzzle[]>(resolve(data, `puzzles-${pack}.json`))) taken.add(canonicalKey(puzzle));
  }
  for (const puzzle of readJson<Puzzle[]>(resolve(data, "legacy-puzzles.json"))) taken.add(canonicalKey(puzzle));
  // The ランダム pool (src/game/random-pool.ts) is another place a player meets boards.
  const pool = readJson<Record<string, string[]>>(resolve(data, "random-pool.json"));
  for (const code of Object.values(pool).flat()) taken.add(canonicalKey(decodePoolBoard(code)));
  return taken;
}

/** Board sizes in the start of 中級: mostly 9×9 and 8×8, a few 10×10. */
function shapeFor(seed: number): { size: number; givens: number; difficulty: Difficulty } {
  const rng = mulberry32(seed);
  const roll = rng.next();
  if (roll < 0.38) return { size: 8, givens: 1, difficulty: "normal" };
  if (roll < 0.9) return { size: 9, givens: rng.next() < 0.75 ? 1 : 0, difficulty: rng.next() < 0.5 ? "normal" : "hard" };
  return { size: 10, givens: rng.next() < 0.5 ? 1 : 0, difficulty: "hard" };
}

export function judge(puzzle: Puzzle): Candidate | null {
  const scores = scoreHuman(puzzle);
  if (!scores.solved || scores.trials > 0 || scores.key !== "count-2") return null;
  if (scores.keyMoves < EXTRA_SPEC.minKeyMoves || scores.climaxes < EXTRA_SPEC.minClimaxes) return null;
  if (scores.fun < FUN_MIN || scores.search < SEARCH_MIN || scores.search > SEARCH_MAX) return null;
  if (scorePuzzle(puzzle).tier !== "contra") return null;
  return { puzzle, fun: scores.fun, search: scores.search, keyMoves: scores.keyMoves, climaxes: scores.climaxes, difficulty: scores.difficulty };
}

function make() {
  // Workers differ by PART only: each starts from its own seed range.
  const part = Number(process.env.PART ?? 0);
  const minutes = Number(process.env.MINUTES ?? 30);
  const stopAt = Date.now() + minutes * 60_000;
  mkdirSync(work, { recursive: true });
  const out = resolve(work, `part${part}.json`);
  const statePath = resolve(work, `part${part}.seed.json`);
  const made: Candidate[] = existsSync(out) ? readJson<Candidate[]>(out) : [];
  const taken = takenKeys();
  for (const item of made) taken.add(canonicalKey(item.puzzle));
  let seed = existsSync(statePath) ? readJson<number>(statePath) : 31_000_000 + part * 1_000_000;
  let tries = 0;
  while (Date.now() < stopAt) {
    const shape = shapeFor(seed);
    const minRegion = shape.difficulty === "normal" ? 3 : 4;
    const crafted = craftPuzzle({ ...shape, minRegion, seed });
    seed += 1;
    if (!crafted || !legalLater(crafted, minRegion)) continue;
    tries += 1;
    const climbed = climbHuman(crafted, EXTRA_SPEC, minRegion, seed, 500);
    seed += 1;
    const key = canonicalKey(climbed.puzzle);
    if (!climbed.meets || taken.has(key) || !legalLater(climbed.puzzle, minRegion)) continue;
    const candidate = judge(climbed.puzzle);
    if (!candidate) {
      console.error(`miss ${shape.size} fun ${climbed.scores.fun} search ${climbed.scores.search.toFixed(0)} keys ${climbed.scores.keyMoves}`);
      continue;
    }
    taken.add(key);
    made.push(candidate);
    writeFileSync(out, JSON.stringify(made));
    writeFileSync(statePath, JSON.stringify(seed));
    console.error(`ok #${made.length} ${shape.size}x${shape.size} g${shape.givens} fun ${candidate.fun} search ${candidate.search.toFixed(0)} keys ${candidate.keyMoves} climax ${candidate.climaxes} (tries ${tries})`);
  }
  writeFileSync(statePath, JSON.stringify(seed));
}

function apply() {
  const count = Number(process.env.COUNT ?? 100);
  const pool = readdirSync(work)
    .filter((name) => /^part\d+\.json$/.test(name))
    .flatMap((name) => readJson<Candidate[]>(resolve(work, name)));
  // Re-check every board here, so apply does not trust what make wrote.
  const seen = takenKeys();
  const fresh: Candidate[] = [];
  for (const item of pool) {
    const key = canonicalKey(item.puzzle);
    if (seen.has(key)) continue;
    const judged = judge(item.puzzle);
    if (!judged) continue;
    seen.add(key);
    fresh.push(judged);
  }
  if (fresh.length < count) throw new Error(`only ${fresh.length} boards pass; run make longer`);
  // Spread the picks over the search band (a gentle climb through the chapter): cut the band
  // into `count` equal slices of the sorted pool and take the most fun board of each slice.
  fresh.sort((a, b) => a.search - b.search);
  const picks: Candidate[] = [];
  for (let slot = 0; slot < count; slot += 1) {
    const from = Math.floor((slot * fresh.length) / count);
    const to = Math.floor(((slot + 1) * fresh.length) / count);
    const slice = fresh.slice(from, Math.max(to, from + 1));
    picks.push(slice.sort((a, b) => b.fun - a.fun)[0]!);
  }
  // A batch is appended after the boards already there, which keep their ids and steps. Inside a
  // batch the boards go from the least searching to the most (ladder-order.ts keeps pack order).
  picks.sort((a, b) => a.search - b.search);
  // 番外 boards are their own chunks (catalog.ts loadPuzzle), numbered on in the normal pack's ids:
  // puzzles-extra.json up to EXTRA2_FROM, puzzles-extra-2.json after. A batch must not straddle it.
  const codes = readJson<string[]>(resolve(data, "extra-index.json"));
  const start = EXTRA_FROM + codes.length;
  const file = start >= EXTRA2_FROM ? "puzzles-extra-2.json" : "puzzles-extra.json";
  if (start < EXTRA2_FROM && start + count > EXTRA2_FROM) throw new Error(`a batch from ${start} would cross ${EXTRA2_FROM}`);
  const normal = readJson<Puzzle[]>(resolve(data, file));
  if (normal.some((puzzle) => puzzle.level >= start)) throw new Error(`${file} already has levels from ${start}`);
  picks.forEach((item, position) => {
    const level = start + position;
    const puzzle: Puzzle = { ...item.puzzle, id: `normal-${level}`, difficulty: "normal", level };
    normal.push(puzzle);
    // A new 番外 board's catalog hash is its id (extra-index.ts), so the list stays small.
    codes.push(encodeExtra({ size: puzzle.size, difficulty: item.difficulty, fun: item.fun, hash: puzzle.id }, puzzle.id));
  });
  writeFileSync(resolve(data, file), JSON.stringify(normal));
  writeFileSync(resolve(data, "extra-index.json"), `[\n${codes.map((code) => JSON.stringify(code)).join(",\n")}\n]\n`);
  const sizes = new Map<number, number>();
  for (const item of picks) sizes.set(item.puzzle.size, (sizes.get(item.puzzle.size) ?? 0) + 1);
  const funs = picks.map((item) => item.fun).sort((a, b) => a - b);
  console.log(`levels ${start}–${start + count - 1}; pool ${fresh.length}, picked ${picks.length}: sizes ${[...sizes].map(([size, n]) => `${size}×${size}:${n}`).join(" ")}, fun ${funs[0]}–${funs.at(-1)} (median ${funs[Math.floor(funs.length / 2)]}), search ${picks[0]!.search.toFixed(0)}–${picks.at(-1)!.search.toFixed(0)}`);
}
