/**
 * Boards for the 20-level 巡 (round) loops of レベル1001〜2000 (the player chose this layout,
 * 2026-12-19; src/game/loops.ts lays them out). The rounds mix board kinds the 番外 chapter did
 * not have: quick 8×8 warm-ups, 11×11 boards built around 2色の数え上げ, and 10×10 / 11×11
 * boards built around 大きな組 (count-n), with an 11×11 大物 closing every round.
 *
 *   KIND=group11 PART=0 MINUTES=60 npx tsx scripts/gen/build-loops.ts make   # resumable; 4 workers per kind
 *   SECTION=0 npx tsx scripts/gen/build-loops.ts apply   # appends a section's boards to puzzles-extra-3.json + extra-index.json
 *
 * New boards are normal-2056… (ids no catalog has used), one contiguous run per kind, in the
 * order of LOOP_KINDS, each run sorted by search so later rounds get the weightier boards.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { canonicalKey } from "../../src/game/canonical.ts";
import { encodeExtra } from "../../src/game/extra-index.ts";
import { EXTRA_FROM } from "../../src/game/chapters.ts";
import { LOOP_KINDS, SECTIONS, sectionCount, type LoopKind } from "../../src/game/loops.ts";
import { decodePoolBoard } from "../../src/game/random-pool.ts";
import { scoreHuman } from "../../src/game/human-score.ts";
import { traceHuman } from "../../src/game/human.ts";
import { mulberry32 } from "../../src/game/rng.ts";
import type { Puzzle } from "../../src/game/types.ts";
import { craftPuzzle } from "./generators.ts";
import { judge, KINDS, type Candidate } from "./loop-kinds.ts";
import { climbHuman, legalLater } from "./human-climb.ts";

const root = resolve(import.meta.dirname, "../..");
const data = resolve(root, "src/data");
const work = resolve(root, ".loops-build");

/**
 * How make climbs (measured 2026-12-20 against the earlier way, same judge, 5–7 min per kind:
 * 11×11 大きな組 3.7 → 17.9 accepted boards/min, fun and search spread unchanged).
 * - The crafter keeps any quiet, legal board instead of asking the old solver for a
 *   contra/nested tier: the climb decides the technique anyway.
 * - The climb scores each step from the board as it faces, without trial search; the full score
 *   (8 orientations, trials) is only used by judge, which every kept board passes.
 * FAST=0 brings back the earlier way.
 */
const FAST = process.env.FAST !== "0";
const climbScore = (puzzle: Puzzle) => scoreHuman(puzzle, traceHuman(puzzle, { trials: false }), { oneView: true });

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
    const crafted = craftPuzzle({ difficulty: want.craft, size: want.size, givens: want.givens(), minRegion: want.minRegion, seed }, { quietOnly: FAST });
    seed += 1;
    if (!crafted || !legalLater(crafted, want.minRegion)) continue;
    tries += 1;
    let climbed = climbHuman(crafted, want.spec, want.minRegion, seed + rng.int(1000), Number(process.env.STEPS ?? 250), FAST ? climbScore : undefined);
    seed += 1;
    // A board that already needs the right technique but falls a little short on fun gets a second climb.
    if (climbed.meets && climbed.scores.fun < want.funMin && climbed.scores.fun >= want.funMin - 8) {
      const again = climbHuman(climbed.puzzle, want.spec, want.minRegion, seed + rng.int(1000), 300, FAST ? climbScore : undefined);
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
    const pool = poolFor(kind, takenKeys());
    console.log(`${kind}: ${pool.length}/${SECTIONS.map((section) => sectionCount(section, kind)).join("+")} search ${pool.map((item) => Math.round(item.search)).sort((a, b) => a - b).join(",")}`);
  }
}

function apply() {
  // SECTION is the index in loops.ts SECTIONS whose new boards to add (they go after the list's end).
  const section = SECTIONS[Number(process.env.SECTION ?? -1)];
  if (!section) throw new Error(`SECTION must be 0–${SECTIONS.length - 1}`);
  const codes = readJson<string[]>(resolve(data, "extra-index.json"));
  if (EXTRA_FROM + codes.length !== section.newFrom) throw new Error(`extra-index ends at ${EXTRA_FROM + codes.length - 1}; the section expects new boards from ${section.newFrom}`);
  const packPath = resolve(data, "puzzles-extra-3.json");
  const pack = readJson<Puzzle[]>(packPath);
  const seen = takenKeys();
  const chosen = new Map<LoopKind, Candidate[]>();
  const spread = (fresh: Candidate[], count: number) => {
    // Equal slices of the pool sorted by search, the most fun board of each slice.
    fresh.sort((a, b) => a.search - b.search);
    const picks: Candidate[] = [];
    for (let slot = 0; slot < count; slot += 1) {
      const from = Math.floor((slot * fresh.length) / count);
      const to = Math.floor(((slot + 1) * fresh.length) / count);
      picks.push(fresh.slice(from, Math.max(to, from + 1)).sort((a, b) => b.fun - a.fun)[0]!);
    }
    return picks.sort((a, b) => a.search - b.search);
  };
  for (const kind of LOOP_KINDS.filter((one) => one !== "group11" && one !== "boss")) {
    const count = sectionCount(section, kind);
    const fresh = poolFor(kind, seen);
    if (fresh.length < count) throw new Error(`${kind}: only ${fresh.length} of ${count} boards pass; run make longer`);
    const picks = spread(fresh, count);
    for (const item of fresh) if (!picks.includes(item)) seen.delete(canonicalKey(item.puzzle));
    chosen.set(kind, picks);
  }
  // Every round's 19th and 20th levels are a pair of 11×11 大きな組 boards: spread picks taken two by
  // two, the lighter one for slot 19 and the weightier one, the round's 大物, for slot 20. The pairs
  // climb from round to round, so the 大物 do too.
  const rounds = sectionCount(section, "boss");
  if (sectionCount(section, "group11") !== rounds) throw new Error("a round needs one 11×11 大きな組 board and one 大物");
  const eleven = poolFor("group11", seen).filter((item) => judge("boss", item.puzzle));
  if (eleven.length < 2 * rounds) throw new Error(`11×11 大きな組: only ${eleven.length} of ${2 * rounds} boards pass; run make longer`);
  const pairs = spread(eleven, 2 * rounds);
  chosen.set("group11", pairs.filter((_, index) => index % 2 === 0));
  chosen.set("boss", pairs.filter((_, index) => index % 2 === 1));
  const boards: Puzzle[] = [];
  let level = section.newFrom;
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
  writeFileSync(packPath, JSON.stringify([...pack, ...boards]));
  writeFileSync(resolve(data, "extra-index.json"), `[\n${codes.map((code) => JSON.stringify(code)).join(",\n")}\n]\n`);
}
