/**
 * Rebuild 50 puzzles per difficulty with the tournament winner.
 * Board sizes and given counts stay with the level they have now.
 * Levels 1–5 stay easy. Later levels must be thoughtful.
 *
 *   npx tsx scripts/gen/build-pack.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { canonicalKey } from "../../src/game/canonical.ts";
import { FUN_MIN, type Scores } from "../../src/game/evaluate.ts";
import { isThoughtful, measurePuzzle, minRegionFor, regionShape } from "../../src/game/opening.ts";
import { arrangeLevels, orderProblems } from "../../src/game/order.ts";
import type { Difficulty, Puzzle } from "../../src/game/types.ts";
import { BLEND, CRAFT, GENERATORS, polishBoard } from "./generators.ts";
import type { Generator } from "./types.ts";

const root = resolve(import.meta.dirname, "../..");
const data = resolve(root, "src/data");
const seen = new Set<string>();

const winnerId = (() => {
  try {
    const results = JSON.parse(readFileSync(resolve(root, "docs/generator-tournament/results.json"), "utf8")) as { winner3?: string; winner2?: string };
    return results.winner3 || results.winner2 || "blend";
  } catch {
    return "blend";
  }
})();
const generator: Generator = [...GENERATORS, BLEND, CRAFT].find((item) => item.id === winnerId) ?? CRAFT;
console.error(`using ${generator.id}`);

type Made = { puzzle: Puzzle; scores: Scores; key: string; min: number; instant: number; logic: number; tiny: number; straight: number };

const notes: string[] = [];
const packs: Record<Difficulty, Made[]> = { normal: [], hard: [], ultra: [] };

for (const difficulty of ["normal", "hard", "ultra"] as const) {
  const current = JSON.parse(readFileSync(resolve(data, `puzzles-${difficulty}.json`), "utf8")) as Puzzle[];
  const easy = current.filter((puzzle) => puzzle.level <= 5).map((puzzle) => keepEasy(puzzle));
  const laterSlots = current.filter((puzzle) => puzzle.level > 5);
  const later: Made[] = [];
  for (const slot of laterSlots) {
    const made = findThoughtful(slot);
    later.push(made);
    console.error(`${slot.id} size ${slot.size} min ${made.min} ${made.scores.tier} instant ${made.instant} logic ${made.logic}`);
  }
  const ordered = arrangeLevels(later);
  const rows = [...easy, ...ordered];
  const problems = orderProblems(rows);
  if (problems.length > 0) console.error(problems.slice(0, 8).join("\n"));
  packs[difficulty] = rows;
}

const index: { id: string; difficulty: string; level: number; size: number; hash: string }[] = [];
const table: Record<string, Scores & { instant: number; logic: number; tiny: number; straight: number; min: number }> = {};
const quota = new Map<string, number>();
for (const difficulty of ["normal", "hard", "ultra"] as const) {
  const puzzles = packs[difficulty].map((row, level) => {
    const puzzle: Puzzle = { ...row.puzzle, id: `${difficulty}-${level + 1}`, difficulty, level: level + 1 };
    table[puzzle.id] = { difficulty: row.scores.difficulty, fun: row.scores.fun, substance: row.scores.substance, tier: row.scores.tier, instant: row.instant, logic: row.logic, tiny: row.tiny, straight: row.straight, min: row.min };
    const key = `${difficulty}:${puzzle.size}:${puzzle.givens.length}:${row.scores.tier}`;
    quota.set(key, (quota.get(key) ?? 0) + 1);
    index.push({ id: puzzle.id, difficulty, level: puzzle.level, size: puzzle.size, hash: canonicalKey(puzzle) });
    return puzzle;
  });
  writeFileSync(resolve(data, `puzzles-${difficulty}.json`), JSON.stringify(puzzles));
}
writeFileSync(resolve(data, "catalog-index.json"), JSON.stringify(index));
const scoresOnly = Object.fromEntries(Object.entries(table).map(([id, score]) => [id, { difficulty: score.difficulty, substance: score.substance, tier: score.tier }]));
writeFileSync(resolve(data, "level-scores.json"), JSON.stringify(scoresOnly));
writeQuotas(quota);
writeBands(table);
writeProfile(table);
writeFileSync(resolve(root, "docs/generator-tournament/pack-notes.json"), JSON.stringify({ generator: generator.id, notes }, null, 2));
console.log(notes.join("\n") || "no relaxations");

function keepEasy(slot: Puzzle): Made {
  const opening = measurePuzzle(slot);
  const shape = regionShape(slot.size, slot.regions);
  const key = canonicalKey(slot);
  seen.add(key);
  return {
    puzzle: slot,
    scores: { difficulty: opening.difficulty, fun: opening.fun, substance: opening.substance, tier: opening.tier as Scores["tier"] },
    key,
    min: shape.min,
    instant: opening.instantCats,
    logic: opening.logicCats,
    tiny: shape.tiny,
    straight: shape.shortStraight,
  };
}

function findThoughtful(slot: Puzzle): Made {
  const wanted = minRegionFor(slot.difficulty, slot.level);
  const floors = wanted > 3 ? [wanted, wanted - 1] : [wanted];
  for (const floor of floors) {
    const polished = polishBoard(slot, floor);
    const fromPolish = polished ? taken(polished, floor, wanted, slot) : null;
    if (fromPolish) return fromPolish;
    const started = Date.now();
    let seed = 9_000_000 + slot.level * 1300 + slot.size * 17 + floor;
    while (Date.now() - started < 12000) {
      const puzzle = generator.generate({
        difficulty: slot.difficulty,
        size: slot.size,
        givens: slot.givens.length,
        minRegion: floor,
        seed,
      });
      seed += 1;
      if (!puzzle) continue;
      const made = taken(puzzle, floor, wanted, slot);
      if (made) return made;
    }
  }
  throw new Error(`no thoughtful puzzle for ${slot.id} size ${slot.size}`);
}

function taken(puzzle: Puzzle, floor: number, wanted: number, slot: Puzzle): Made | null {
  const shape = regionShape(puzzle.size, puzzle.regions);
  const opening = measurePuzzle(puzzle);
  if (opening.tier === "unsolved" || opening.fun < FUN_MIN[opening.tier]) return null;
  if (!isThoughtful({ ...puzzle, level: slot.level }, opening, shape, floor)) return null;
  const key = canonicalKey(puzzle);
  if (seen.has(key)) return null;
  seen.add(key);
  if (floor < wanted) notes.push(`${slot.id} size ${slot.size}: min region ${floor} (wanted ${wanted})`);
  return {
    puzzle,
    scores: { difficulty: opening.difficulty, fun: opening.fun, substance: opening.substance, tier: opening.tier },
    key,
    min: shape.min,
    instant: opening.instantCats,
    logic: opening.logicCats,
    tiny: shape.tiny,
    straight: shape.shortStraight,
  };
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

/** 50 puzzles per difficulty. Levels 1–5 are easy. Later puzzles are thoughtful. */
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

function writeProfile(scores: Record<string, { tier: string }>) {
  const bands: { difficulty: string; size: number; givens: number; tier: string; count: number; levels: string }[] = [];
  for (const difficulty of ["normal", "hard", "ultra"] as const) {
    const groups = new Map<string, number[]>();
    packs[difficulty].forEach((row, index) => {
      const level = index + 1;
      const tier = scores[`${difficulty}-${level}`]?.tier ?? "";
      const key = `${row.puzzle.size}:${row.puzzle.givens.length}:${tier}`;
      const levels = groups.get(key) ?? [];
      levels.push(level);
      groups.set(key, levels);
    });
    for (const [key, levels] of groups) {
      const [size, givens, tier] = key.split(":");
      bands.push({
        difficulty,
        size: Number(size),
        givens: Number(givens),
        tier: tier!,
        count: levels.length,
        levels: compress(levels.sort((a, b) => a - b)),
      });
    }
  }
  writeFileSync(
    resolve(data, "difficulty-profile.json"),
    JSON.stringify({ pack: "fifty", stamp: "thoughtful", generatedAt: new Date().toISOString(), total: 150, bands }, null, 2),
  );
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

function writeBands(scores: Record<string, { tier: string; difficulty: number; substance: number; instant: number; logic: number; tiny: number; min: number }>) {
  const lines = ["# 難しさと解きごたえの帯", "", "6問目以降は、1・2マスの領域を置かず、開始時にねこが確定しない。仮置きなしで確定するねこは、通常とハードでは半数以下、超難問では3匹以下。通常とハードは1段以上、超難問は2段の仮置きが要る。", ""];
  for (const difficulty of ["normal", "hard", "ultra"] as const) {
    const name = difficulty === "normal" ? "通常" : difficulty === "hard" ? "ハード" : "超難問";
    const rows = Object.entries(scores)
      .filter(([id]) => id.startsWith(`${difficulty}-`))
      .map(([id, score]) => ({ level: Number(id.slice(difficulty.length + 1)), ...score }));
    const later = rows.filter((row) => row.level > 5);
    const mins = later.map((row) => row.min);
    const logics = later.map((row) => row.logic);
    lines.push(`## ${name}（50問）`, "");
    lines.push(`6問目以降の最小領域は ${Math.min(...mins)}〜${Math.max(...mins)}。仮置きなしで確定するねこは ${Math.min(...logics)}〜${Math.max(...logics)} 匹。開始時の即決は ${later.every((row) => row.instant === 0) ? "ゼロ" : "残っている"}。`, "");
    lines.push("| レベル | 段 | 難しさ | 解きごたえ | 最小領域 | 即決 | 仮置きなし |");
    lines.push("| --- | --- | ---: | ---: | ---: | ---: | ---: |");
    for (const row of rows) {
      lines.push(`| ${row.level} | ${row.tier} | ${row.difficulty} | ${row.substance} | ${row.min} | ${row.instant} | ${row.logic} |`);
    }
    lines.push("");
  }
  writeFileSync(resolve(root, "docs/difficulty-bands.md"), lines.join("\n"));
}
