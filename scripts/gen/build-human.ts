/**
 * Rebuild levels 6–50 of each difficulty so every level needs the key
 * technique its spec names (src/game/human-score.ts), with climaxes and no
 * guessing. Board sizes and given counts stay with the slots they have now.
 *
 *   npx tsx scripts/gen/build-human.ts make normal   # writes .human-build/normal.json
 *   npx tsx scripts/gen/build-human.ts make hard
 *   npx tsx scripts/gen/build-human.ts make ultra
 *   SLOT_MS=120000 npx tsx scripts/gen/build-human.ts fix ultra   # retries only the levels that missed their spec
 *   npx tsx scripts/gen/build-human.ts merge         # writes the packs and data files
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { canonicalKey } from "../../src/game/canonical.ts";
import { scorePuzzle } from "../../src/game/evaluate.ts";
import { HUMAN_LABEL } from "../../src/game/human.ts";
import { HUMAN_FUN_MIN, scoreHuman, specFor, specGap, type HumanScores } from "../../src/game/human-score.ts";
import { EXTRA_FROM } from "../../src/game/chapters.ts";
import { minRegionFor } from "../../src/game/opening.ts";
import type { Difficulty, Puzzle } from "../../src/game/types.ts";
import { craftPuzzle } from "./generators.ts";
import { climbHuman, legalLater, type Climbed } from "./human-climb.ts";

const root = resolve(import.meta.dirname, "../..");
const data = resolve(root, "src/data");
const work = resolve(root, ".human-build");
const NAMES: Record<Difficulty, string> = { normal: "通常", hard: "ハード", ultra: "超難問" };
const SLOT_MS = Number(process.env.SLOT_MS ?? 25000);
const ENOUGH = Number(process.env.ENOUGH ?? 3);

const [command, which] = process.argv.slice(2);
if (command === "make" && (which === "normal" || which === "hard" || which === "ultra")) make(which);
else if (command === "fix" && (which === "normal" || which === "hard" || which === "ultra")) make(which, true);
else if (command === "merge") merge();
else if (command === "rescore") rescore();
else {
  console.error("usage: build-human.ts make <normal|hard|ultra> | merge | rescore");
  process.exit(1);
}

type Made = { slot: number; puzzle: Puzzle; scores: HumanScores; relaxed: boolean };

function make(difficulty: Difficulty, fixOnly = false) {
  const current = (JSON.parse(readFileSync(resolve(data, `puzzles-${difficulty}.json`), "utf8")) as Puzzle[]).sort((a, b) => a.level - b.level);
  const seen = new Set(current.filter((puzzle) => puzzle.level <= 5).map((puzzle) => canonicalKey(puzzle)));
  const previous = fixOnly ? (JSON.parse(readFileSync(resolve(work, `${difficulty}.json`), "utf8")) as Made[]) : [];
  for (const item of previous) if (!item.relaxed) seen.add(canonicalKey(item.puzzle));
  const made: Made[] = [];
  // fix can run in parallel: PARTS processes, each retrying every PARTS-th missed level.
  const parts = Number(process.env.PARTS ?? 1);
  const part = Number(process.env.PART ?? 0);
  const missed = previous.filter((item) => item.relaxed).map((item) => item.slot);
  for (const slot of current) {
    // 番外 boards (normal-201…) have their own builder, scripts/gen/build-extra.ts.
    if (slot.level <= 5 || slot.level >= EXTRA_FROM) continue;
    const kept = previous.find((item) => item.slot === slot.level && !item.relaxed);
    if (kept) {
      made.push(kept);
      continue;
    }
    if (fixOnly && missed.indexOf(slot.level) % parts !== part) {
      made.push(previous.find((item) => item.slot === slot.level)!);
      continue;
    }
    const spec = specFor(difficulty, slot.level)!;
    const minRegion = minRegionFor(difficulty, slot.level);
    const started = Date.now();
    const found: Climbed[] = [];
    let best: Climbed | null = null;
    let seed = 7_000_000 + slot.level * 7919 + slot.size * 31 + (fixOnly ? Number(process.env.SEED_OFFSET ?? 500_000) : 0);
    let first = true;
    while (Date.now() - started < SLOT_MS && found.length < ENOUGH) {
      let start: Puzzle | null = first && legalLater(slot, minRegion) ? slot : null;
      first = false;
      while (!start && Date.now() - started < SLOT_MS) {
        const crafted = craftPuzzle({ difficulty, size: slot.size, givens: slot.givens.length, minRegion, seed });
        seed += 1;
        if (crafted && legalLater(crafted, minRegion)) start = crafted;
      }
      if (!start) break;
      const climbed = climbHuman(start, spec, minRegion, seed, 600);
      seed += 1;
      const key = canonicalKey(climbed.puzzle);
      if (seen.has(key)) continue;
      if (!best || climbed.value > best.value) best = climbed;
      if (climbed.meets && climbed.scores.fun >= HUMAN_FUN_MIN) found.push(climbed);
    }
    const pick = found.sort((a, b) => b.scores.fun - a.scores.fun)[0] ?? best;
    if (!pick) throw new Error(`nothing for ${slot.id}`);
    seen.add(canonicalKey(pick.puzzle));
    const relaxed = !(pick.meets && pick.scores.fun >= HUMAN_FUN_MIN);
    made.push({ slot: slot.level, puzzle: { ...pick.puzzle, difficulty, level: slot.level, id: slot.id }, scores: pick.scores, relaxed });
    const s = pick.scores;
    console.error(`${slot.id} ${slot.size} ${relaxed ? "RELAXED" : "ok"} ${s.key} keys ${s.keyMoves} climax ${s.climaxes} wide ${s.widestCount} fun ${s.fun} diff ${s.difficulty} ${((Date.now() - started) / 1000).toFixed(1)}s`);
  }
  mkdirSync(work, { recursive: true });
  writeFileSync(resolve(work, fixOnly && parts > 1 ? `${difficulty}.part${part}.json` : `${difficulty}.json`), JSON.stringify(made));
}

type Row = { puzzle: Puzzle; human: HumanScores; old: ReturnType<typeof scorePuzzle>; stage: number };

function merge() {
  const index: { id: string; difficulty: Difficulty; level: number; size: number; hash: string }[] = [];
  const levelScores: Record<string, { difficulty: number; substance: number; tier: string; key: string | null; fun: number }> = {};
  const quota = new Map<string, number>();
  const packs: Record<Difficulty, Row[]> = { normal: [], hard: [], ultra: [] };
  const relaxedNotes: string[] = [];
  for (const difficulty of ["normal", "hard", "ultra"] as const) {
    const current = (JSON.parse(readFileSync(resolve(data, `puzzles-${difficulty}.json`), "utf8")) as Puzzle[]).sort((a, b) => a.level - b.level);
    const builtPath = resolve(work, `${difficulty}.json`);
    if (!existsSync(builtPath)) throw new Error(`run make ${difficulty} first`);
    const built = JSON.parse(readFileSync(builtPath, "utf8")) as Made[];
    // Overlay levels that a parallel fix found.
    for (let part = 0; existsSync(resolve(work, `${difficulty}.part${part}.json`)); part += 1) {
      for (const item of JSON.parse(readFileSync(resolve(work, `${difficulty}.part${part}.json`), "utf8")) as Made[]) {
        const at = built.findIndex((old) => old.slot === item.slot);
        if (at >= 0 && built[at]!.relaxed && !item.relaxed) built[at] = item;
      }
    }
    for (const item of built) if (item.relaxed) relaxedNotes.push(`${difficulty}-${item.slot}`);
    const easy = current.filter((puzzle) => puzzle.level <= 5).map((puzzle) => rowOf(puzzle, 0));
    // Order: by stage (the spec's key technique), then by human difficulty.
    const later = built
      .map((item) => rowOf(item.puzzle, stageOf(difficulty, item.slot)))
      .sort((a, b) => a.stage - b.stage || a.human.difficulty - b.human.difficulty || a.puzzle.size - b.puzzle.size);
    const rows = [...easy, ...later];
    packs[difficulty] = rows;
    const puzzles = rows.map((row, position) => {
      const puzzle: Puzzle = { ...row.puzzle, id: `${difficulty}-${position + 1}`, difficulty, level: position + 1 };
      const tier = row.old.tier;
      levelScores[puzzle.id] = { difficulty: row.human.difficulty, substance: row.old.substance, tier, key: row.human.key, fun: row.human.fun };
      const key = `${difficulty}:${puzzle.size}:${puzzle.givens.length}:${tier}`;
      quota.set(key, (quota.get(key) ?? 0) + 1);
      index.push({ id: puzzle.id, difficulty, level: puzzle.level, size: puzzle.size, hash: canonicalKey(puzzle) });
      return puzzle;
    });
    // 番外 boards (normal-201…) keep their ids and boards: they are not rebuilt here.
    for (const puzzle of current.filter((item) => item.level >= EXTRA_FROM)) {
      const row = rowOf(puzzle, 0);
      levelScores[puzzle.id] = { difficulty: row.human.difficulty, substance: row.old.substance, tier: row.old.tier, key: row.human.key, fun: row.human.fun };
      index.push({ id: puzzle.id, difficulty, level: puzzle.level, size: puzzle.size, hash: canonicalKey(puzzle) });
      puzzles.push(puzzle);
    }
    writeFileSync(resolve(data, `puzzles-${difficulty}.json`), JSON.stringify(puzzles));
  }
  writeFileSync(resolve(data, "catalog-index.json"), JSON.stringify(index));
  writeFileSync(resolve(data, "level-scores.json"), JSON.stringify(levelScores));
  writeQuotas(quota);
  writeProfile(packs);
  writeBands(packs);
  console.log(relaxedNotes.length > 0 ? `relaxed: ${relaxedNotes.join(", ")}` : "every level meets its spec");
}

/**
 * After a change to human-score.ts: rescore the packs as they are (no puzzle changes), refresh
 * level-scores.json and docs/difficulty-bands.md. Then rerun scripts/build-ladder.ts.
 */
function rescore() {
  const levelScores = JSON.parse(readFileSync(resolve(data, "level-scores.json"), "utf8")) as Record<string, { difficulty: number; fun: number; key: string | null }>;
  const packs: Record<Difficulty, Row[]> = { normal: [], hard: [], ultra: [] };
  for (const difficulty of ["normal", "hard", "ultra"] as const) {
    const puzzles = (JSON.parse(readFileSync(resolve(data, `puzzles-${difficulty}.json`), "utf8")) as Puzzle[]).sort((a, b) => a.level - b.level);
    packs[difficulty] = puzzles.map((puzzle) => rowOf(puzzle, 0));
    for (const row of packs[difficulty]) {
      const entry = levelScores[row.puzzle.id];
      if (!entry) throw new Error(`level-scores.json has no ${row.puzzle.id}`);
      Object.assign(entry, { difficulty: row.human.difficulty, key: row.human.key, fun: row.human.fun });
    }
  }
  writeFileSync(resolve(data, "level-scores.json"), JSON.stringify(levelScores));
  writeBands(packs);
  console.log("rescored every puzzle in the packs");
}

function rowOf(puzzle: Puzzle, stage: number): Row {
  return { puzzle, human: scoreHuman(puzzle), old: scorePuzzle(puzzle), stage };
}

/** Levels that share a spec key form one stage. */
function stageOf(difficulty: Difficulty, level: number): number {
  const spec = specFor(difficulty, level);
  if (!spec) return 0;
  const keys = [...new Set(Array.from({ length: 45 }, (_, i) => JSON.stringify(specFor(difficulty, i + 6))))];
  return keys.indexOf(JSON.stringify(spec)) + 1;
}

function writeQuotas(counts: Map<string, number>) {
  const lines = [...counts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, count]) => {
      const [difficulty, size, givens, tier] = key.split(":");
      return `  { difficulty: "${difficulty}", size: ${size}, givens: ${givens}, tier: "${tier}", count: ${count} },`;
    });
  writeFileSync(
    resolve(root, "src/game/quotas.ts"),
    `import type { Difficulty } from "./types.ts";
import type { Tier } from "./rate.ts";

/** 50 puzzles per difficulty, counted by the older deduce.ts tier. Written by scripts/gen/build-human.ts. */
export type Quota = {
  difficulty: Difficulty;
  size: number;
  givens: number;
  tier: Exclude<Tier, "unsolved">;
  count: number;
};

export const QUOTAS: Quota[] = [
${lines.join("\n")}
];

export function quotaTotal(): number {
  return QUOTAS.reduce((sum, quota) => sum + quota.count, 0);
}
`,
  );
}

function writeProfile(packs: Record<Difficulty, Row[]>) {
  const bands: { difficulty: string; size: number; givens: number; key: string; count: number; levels: string }[] = [];
  for (const difficulty of ["normal", "hard", "ultra"] as const) {
    const groups = new Map<string, number[]>();
    packs[difficulty].forEach((row, position) => {
      const key = `${row.puzzle.size}:${row.puzzle.givens.length}:${row.human.key}`;
      groups.set(key, [...(groups.get(key) ?? []), position + 1]);
    });
    for (const [key, levels] of groups) {
      const [size, givens, technique] = key.split(":");
      bands.push({ difficulty, size: Number(size), givens: Number(givens), key: technique!, count: levels.length, levels: compress(levels) });
    }
  }
  writeFileSync(resolve(data, "difficulty-profile.json"), `${JSON.stringify({ pack: "fifty", stamp: "human", generatedAt: new Date().toISOString(), total: 150, bands }, null, 2)}\n`);
}

function compress(levels: number[]): string {
  const parts: string[] = [];
  let start = levels[0]!;
  let prev = start;
  for (const level of levels.slice(1)) {
    if (level === prev + 1) {
      prev = level;
      continue;
    }
    parts.push(start === prev ? `${start}` : `${start}-${prev}`);
    start = level;
    prev = level;
  }
  parts.push(start === prev ? `${start}` : `${start}-${prev}`);
  return parts.join(",");
}

function writeBands(packs: Record<Difficulty, Row[]>) {
  const lines = [
    "# 難しさと楽しさの帯",
    "",
    "`scripts/gen/build-human.ts merge` が書き出す。点数は `src/game/human-score.ts`（人の手筋での採点）。通常とハードの1問目から5問目は入門のまま。超難問の1〜5は6問目への坂道。6問目以降は、各レベルが狙いの手筋（山場の手筋）を必要とし、仮置きは要らない。",
    "",
    "| モード | レベル | 狙いの手筋 |",
    "| --- | --- | --- |",
    "| 通常 | 6〜15 | 色ふさぎを2回以上、山場1回以上 |",
    "| 通常 | 16〜50 | 2色の数え上げ、山場1回以上 |",
    "| ハード | 6〜30 | 2色の数え上げを2回以上、山場2回以上 |",
    "| ハード | 31〜50 | 3色以上の数え上げ、数え上げ2回以上、山場2回以上 |",
    "| 超難問 | 1〜5 | 6問目への坂道。1〜2は色ふさぎ、3〜4は2色の数え上げ、5は初めての3色の数え上げ（`scripts/gen/build-ultra-intro.ts`） |",
    "| 超難問 | 6〜25 | 3色以上の数え上げ、数え上げ3回以上、山場2回以上 |",
    "| 超難問 | 26〜50 | 4色以上の数え上げ、数え上げ4回以上、山場2回以上 |",
    "",
  ];
  for (const difficulty of ["normal", "hard", "ultra"] as const) {
    lines.push(`## ${NAMES[difficulty]}`, "");
    lines.push("| レベル | 大きさ | 山場の手筋 | 難しさ | 楽しさ | 数え上げ・色ふさぎの回数 | 山場 | 一本道 | 数え上げの最大 | 単調な最長 |");
    lines.push("| ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |");
    packs[difficulty].forEach((row, position) => {
      const h = row.human;
      lines.push(`| ${position + 1} | ${row.puzzle.size} | ${h.key ? HUMAN_LABEL[h.key] : "—"} | ${h.difficulty} | ${h.fun} | ${h.keyMoves} | ${h.climaxes} | ${h.bottlenecks} | ${h.widestCount || ""} | ${h.longestEasyRun} |`);
    });
    lines.push("");
  }
  lines.push("- 山場: 狙いの手筋のあと、次にその手筋を使うまでに、ねこが2匹以上決まった回数。", "- 一本道: 狙いの手筋で、その時点でその手が1つしかなかった回数。", "- 単調な最長: 単独とロックだけが続いた最長の手数。", "");
  writeFileSync(resolve(root, "docs/difficulty-bands.md"), lines.join("\n"));
}

export { specGap };
