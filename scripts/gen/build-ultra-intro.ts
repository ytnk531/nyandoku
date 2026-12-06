/**
 * Rebuild 超難問 levels 1–5 as a ramp into level 6, instead of singles-only
 * 11×11 boards: attack (1–2), two-color counting (3–4), then a first
 * three-color count (5). Level 6 needs counting 3+ times with two climaxes.
 *
 *   SLOT=1 npx tsx scripts/gen/build-ultra-intro.ts make   # writes .human-build/ultra-intro-1.json
 *   npx tsx scripts/gen/build-ultra-intro.ts apply        # puts levels 1–5 into the pack, data files and aliases
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { canonicalKey } from "../../src/game/canonical.ts";
import { scorePuzzle } from "../../src/game/evaluate.ts";
import { HUMAN_LABEL } from "../../src/game/human.ts";
import { HUMAN_FUN_MIN, scoreHuman, specGap, type HumanSpec } from "../../src/game/human-score.ts";
import type { Puzzle } from "../../src/game/types.ts";
import { craftPuzzle } from "./generators.ts";
import { climbHuman, legalLater, type Climbed } from "./human-climb.ts";

const root = resolve(import.meta.dirname, "../..");
const data = resolve(root, "src/data");
const work = resolve(root, ".human-build");
const SLOT_MS = Number(process.env.SLOT_MS ?? 90000);
const MIN_REGION = 4;

export const ULTRA_INTRO: Record<number, HumanSpec> = {
  1: { key: "attack", minKeyMoves: 2, minClimaxes: 1 },
  2: { key: "attack", minKeyMoves: 3, minClimaxes: 2 },
  3: { key: "count-2", minKeyMoves: 1, minClimaxes: 1 },
  4: { key: "count-2", minKeyMoves: 2, minClimaxes: 2 },
  5: { key: "count-n", minKeyMoves: 2, minClimaxes: 1 },
};

const [command] = process.argv.slice(2);
if (command === "make") make(Number(process.env.SLOT ?? 1));
else if (command === "apply") apply();
else {
  console.error("usage: build-ultra-intro.ts make | apply");
  process.exit(1);
}

function make(level: number) {
  const pack = JSON.parse(readFileSync(resolve(data, "puzzles-ultra.json"), "utf8")) as Puzzle[];
  const slot = pack.find((puzzle) => puzzle.level === level)!;
  const spec = ULTRA_INTRO[level]!;
  const seen = new Set(pack.map((puzzle) => canonicalKey(puzzle)));
  const started = Date.now();
  let seed = 9_100_000 + level * 104_729 + Number(process.env.SEED_OFFSET ?? 0);
  let best: Climbed | null = null;
  const found: Climbed[] = [];
  while (Date.now() - started < SLOT_MS && found.length < 4) {
    const crafted = craftPuzzle({ difficulty: "ultra", size: slot.size, givens: slot.givens.length, minRegion: MIN_REGION, seed });
    seed += 1;
    if (!crafted || !legalLater(crafted, MIN_REGION)) continue;
    const climbed = climbHuman(crafted, spec, MIN_REGION, seed, 500);
    seed += 1;
    if (seen.has(canonicalKey(climbed.puzzle))) continue;
    if (!best || climbed.value > best.value) best = climbed;
    if (climbed.meets && climbed.scores.fun >= HUMAN_FUN_MIN) found.push(climbed);
  }
  const pick = found.sort((a, b) => b.scores.fun - a.scores.fun)[0] ?? best;
  if (!pick) throw new Error(`nothing for level ${level}`);
  const s = pick.scores;
  console.error(`ultra-${level} ${specGap(s, spec) === 0 ? "ok" : "MISS"} ${s.key} keys ${s.keyMoves} climax ${s.climaxes} wide ${s.widestCount} fun ${s.fun} diff ${s.difficulty} found ${found.length}`);
  mkdirSync(work, { recursive: true });
  writeFileSync(resolve(work, process.env.OUT ?? `ultra-intro-${level}.json`), JSON.stringify({ level, puzzle: { ...pick.puzzle, id: slot.id, difficulty: "ultra", level }, meets: specGap(s, spec) === 0 }));
}

function apply() {
  const packPath = resolve(data, "puzzles-ultra.json");
  const pack = JSON.parse(readFileSync(packPath, "utf8")) as Puzzle[];
  const index = JSON.parse(readFileSync(resolve(data, "catalog-index.json"), "utf8")) as { id: string; hash: string }[];
  const scores = JSON.parse(readFileSync(resolve(data, "level-scores.json"), "utf8")) as Record<string, unknown>;
  const aliases = JSON.parse(readFileSync(resolve(data, "puzzle-aliases.json"), "utf8")) as Record<string, string>;
  const rows: string[] = [];
  for (let level = 1; level <= 5; level += 1) {
    const path = resolve(work, `ultra-intro-${level}.json`);
    if (!existsSync(path)) throw new Error(`run make for level ${level}`);
    const made = JSON.parse(readFileSync(path, "utf8")) as { puzzle: Puzzle; meets: boolean };
    if (!made.meets) throw new Error(`level ${level} misses its spec`);
    const at = pack.findIndex((puzzle) => puzzle.level === level);
    const old = pack[at]!;
    const puzzle = { ...made.puzzle, id: old.id, difficulty: "ultra" as const, level };
    pack[at] = puzzle;
    const oldHash = canonicalKey(old);
    const hash = canonicalKey(puzzle);
    if (oldHash !== hash) aliases[oldHash] = hash;
    const entry = index.find((item) => item.id === old.id);
    if (entry) entry.hash = hash;
    const human = scoreHuman(puzzle);
    const legacy = scorePuzzle(puzzle);
    scores[old.id] = { difficulty: human.difficulty, substance: legacy.substance, tier: legacy.tier, key: human.key, fun: human.fun };
    rows.push(`| ${level} | ${puzzle.size} | ${human.key ? HUMAN_LABEL[human.key] : "—"} | ${human.difficulty} | ${human.fun} | ${human.keyMoves} | ${human.climaxes} | ${human.bottlenecks} | ${human.widestCount || ""} | ${human.longestEasyRun} |`);
  }
  writeFileSync(packPath, JSON.stringify(pack));
  writeFileSync(resolve(data, "catalog-index.json"), JSON.stringify(index));
  writeFileSync(resolve(data, "level-scores.json"), JSON.stringify(scores));
  writeFileSync(resolve(data, "puzzle-aliases.json"), `${JSON.stringify(aliases, null, 2)}\n`);
  console.log(rows.join("\n"));
}
