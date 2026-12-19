/**
 * Boards for the 20-level 巡 (round) loops of レベル1001〜2000 (the player chose this layout,
 * 2026-12-19; src/game/loops.ts lays them out). The rounds mix board kinds the 番外 chapter did
 * not have: quick 8×8 warm-ups, 11×11 boards built around 2色の数え上げ, and 10×10 / 11×11
 * boards built around 大きな組 (count-n), with an 11×11 大物 closing every round.
 *
 *   KIND=group11 PART=0 MINUTES=60 npx tsx scripts/gen/build-loops.ts make   # resumable; 4 workers per kind
 *   npx tsx scripts/gen/build-loops.ts apply   # writes puzzles-extra-3.json + extra-index.json
 *
 * New boards are normal-2056… (ids no catalog has used), one contiguous run per kind, in the
 * order of LOOP_KINDS, each run sorted by search so later rounds get the weightier boards.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { canonicalKey } from "../../src/game/canonical.ts";
import { encodeExtra } from "../../src/game/extra-index.ts";
import { EXTRA_FROM } from "../../src/game/chapters.ts";
import { LOOP_COUNTS, LOOP_KINDS, LOOP_NEW_FROM, type LoopKind } from "../../src/game/loops.ts";
import { decodePoolBoard } from "../../src/game/random-pool.ts";
import { mulberry32 } from "../../src/game/rng.ts";
import type { Puzzle } from "../../src/game/types.ts";
import { craftPuzzle } from "./generators.ts";
import { judge, KINDS, type Candidate } from "./loop-kinds.ts";
import { climbHuman, legalLater } from "./human-climb.ts";

const root = resolve(import.meta.dirname, "../..");
const data = resolve(root, "src/data");
const work = resolve(root, ".loops-build");

const command = process.argv[2];
if (command === "make") make();
else if (command === "apply") apply();
else if (command === "status") status();
else {
  console.error("usage: build-loops.ts make | apply | status");
  process.exit(1);
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

function takenKeys(): Set<string> {
  const taken = new Set<string>();
  for (const name of ["catalog-index", "catalog-v3", "catalog-v4", "catalog-v5"]) {
    for (const meta of readJson<{ hash: string }[]>(resolve(data, `${name}.json`))) taken.add(meta.hash);
  }
  for (const [from, to] of Object.entries(readJson<Record<string, string>>(resolve(data, "puzzle-aliases.json")))) {
    taken.add(from);
    taken.add(to);
  }
  for (const pack of ["normal", "hard", "ultra", "extra", "extra-2", "extra-3"]) {
    const path = resolve(data, `puzzles-${pack}.json`);
    if (existsSync(path)) for (const puzzle of readJson<Puzzle[]>(path)) taken.add(canonicalKey(puzzle));
  }
  for (const puzzle of readJson<Puzzle[]>(resolve(data, "legacy-puzzles.json"))) taken.add(canonicalKey(puzzle));
  const pool = readJson<Record<string, string[]>>(resolve(data, "random-pool.json"));
  for (const code of Object.values(pool).flat()) taken.add(canonicalKey(decodePoolBoard(code)));
  return taken;
}

function kindFromEnv(): LoopKind {
  const kind = process.env.KIND as LoopKind | undefined;
  if (!kind || !(kind in KINDS)) throw new Error(`KIND must be one of ${Object.keys(KINDS).join(", ")}`);
  return kind;
}

function make() {
  const kind = kindFromEnv();
  const want = KINDS[kind];
  const part = Number(process.env.PART ?? 0);
  const stopAt = Date.now() + Number(process.env.MINUTES ?? 30) * 60_000;
  mkdirSync(work, { recursive: true });
  const out = resolve(work, `${kind}-part${part}.json`);
  const statePath = resolve(work, `${kind}-part${part}.seed.json`);
  const made: Candidate[] = existsSync(out) ? readJson<Candidate[]>(out) : [];
  const taken = takenKeys();
  for (const name of readdirSync(work).filter((file) => /-part\d+\.json$/.test(file))) {
    for (const item of readJson<Candidate[]>(resolve(work, name))) taken.add(canonicalKey(item.puzzle));
  }
  const kindIndex = LOOP_KINDS.indexOf(kind);
  let seed = existsSync(statePath) ? readJson<number>(statePath) : 41_000_000 + kindIndex * 10_000_000 + part * 1_000_000;
  let tries = 0;
  while (Date.now() < stopAt) {
    const rng = mulberry32(seed);
    const crafted = craftPuzzle({ difficulty: want.craft, size: want.size, givens: want.givens(), minRegion: want.minRegion, seed });
    seed += 1;
    if (!crafted || !legalLater(crafted, want.minRegion)) continue;
    tries += 1;
    let climbed = climbHuman(crafted, want.spec, want.minRegion, seed + rng.int(1000), Number(process.env.STEPS ?? 250));
    seed += 1;
    // A board that already needs the right technique but falls a little short on fun gets a second climb.
    if (climbed.meets && climbed.scores.fun < want.funMin && climbed.scores.fun >= want.funMin - 8) {
      const again = climbHuman(climbed.puzzle, want.spec, want.minRegion, seed + rng.int(1000), 300);
      if (again.meets && again.scores.fun > climbed.scores.fun) climbed = again;
    }
    const key = canonicalKey(climbed.puzzle);
    if (!climbed.meets || taken.has(key) || !legalLater(climbed.puzzle, want.minRegion)) continue;
    const candidate = judge(kind, climbed.puzzle);
    if (!candidate) {
      console.error(`miss ${kind} fun ${climbed.scores.fun} search ${climbed.scores.search.toFixed(0)} key ${climbed.scores.key} keys ${climbed.scores.keyMoves}`);
      continue;
    }
    taken.add(key);
    made.push(candidate);
    writeFileSync(out, JSON.stringify(made));
    writeFileSync(statePath, JSON.stringify(seed));
    console.error(`ok ${kind} #${made.length} fun ${candidate.fun} search ${candidate.search.toFixed(0)} (tries ${tries})`);
  }
  writeFileSync(statePath, JSON.stringify(seed));
}

function poolFor(kind: LoopKind, seen: Set<string>): Candidate[] {
  const fresh: Candidate[] = [];
  // 大物 come from the 11×11 大きな組 runs: the weightiest of them close the rounds.
  const source = kind === "boss" ? "group11" : kind;
  for (const name of readdirSync(work).filter((file) => file.startsWith(`${source}-part`) && file.endsWith(".json") && !file.includes(".seed"))) {
    for (const item of readJson<Candidate[]>(resolve(work, name))) {
      const key = canonicalKey(item.puzzle);
      if (seen.has(key)) continue;
      const judged = judge(kind, item.puzzle);
      if (!judged) continue;
      seen.add(key);
      fresh.push(judged);
    }
  }
  return fresh;
}

function status() {
  if (!existsSync(work)) return console.log("nothing made yet");
  for (const kind of LOOP_KINDS) {
    const pool = poolFor(kind, new Set<string>());
    console.log(`${kind}: ${pool.length}/${LOOP_COUNTS[kind]} search ${pool.map((item) => Math.round(item.search)).sort((a, b) => a - b).join(",")}`);
  }
}

function apply() {
  const codes = readJson<string[]>(resolve(data, "extra-index.json"));
  if (EXTRA_FROM + codes.length !== LOOP_NEW_FROM) throw new Error(`extra-index ends at ${EXTRA_FROM + codes.length - 1}; loops expect new boards from ${LOOP_NEW_FROM}`);
  const seen = takenKeys();
  const chosen = new Map<LoopKind, Candidate[]>();
  // 大物 first, so they take the weightiest 11×11 boards before 大きな組 spreads over the rest.
  for (const kind of ["boss", ...LOOP_KINDS.filter((one) => one !== "boss")] as LoopKind[]) {
    const count = LOOP_COUNTS[kind];
    const fresh = poolFor(kind, seen);
    if (fresh.length < count) throw new Error(`${kind}: only ${fresh.length} of ${count} boards pass; run make longer`);
    fresh.sort((a, b) => a.search - b.search);
    let picks: Candidate[];
    if (kind === "boss") {
      picks = fresh.slice(-count);
    } else {
      // Spread over the band: equal slices of the sorted pool, the most fun board of each slice.
      picks = [];
      for (let slot = 0; slot < count; slot += 1) {
        const from = Math.floor((slot * fresh.length) / count);
        const to = Math.floor(((slot + 1) * fresh.length) / count);
        picks.push(fresh.slice(from, Math.max(to, from + 1)).sort((a, b) => b.fun - a.fun)[0]!);
      }
    }
    // Boards poolFor took but apply did not pick go back for the kinds after this one.
    for (const item of fresh) if (!picks.includes(item)) seen.delete(canonicalKey(item.puzzle));
    chosen.set(kind, picks.sort((a, b) => a.search - b.search));
  }
  const boards: Puzzle[] = [];
  let level = LOOP_NEW_FROM;
  for (const kind of LOOP_KINDS) {
    const picks = chosen.get(kind)!;
    for (const item of picks) {
      const puzzle: Puzzle = { ...item.puzzle, id: `normal-${level}`, difficulty: "normal", level };
      boards.push(puzzle);
      codes.push(encodeExtra({ size: puzzle.size, difficulty: item.difficulty, fun: item.fun, hash: puzzle.id }, puzzle.id));
      level += 1;
    }
    console.log(`${kind}: ${picks.length} boards, search ${picks[0]!.search.toFixed(0)}–${picks.at(-1)!.search.toFixed(0)}, fun ${Math.min(...picks.map((p) => p.fun))}–${Math.max(...picks.map((p) => p.fun))}`);
  }
  writeFileSync(resolve(data, "puzzles-extra-3.json"), JSON.stringify(boards));
  writeFileSync(resolve(data, "extra-index.json"), `[\n${codes.map((code) => JSON.stringify(code)).join(",\n")}\n]\n`);
}
