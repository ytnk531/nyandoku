/**
 * Keep 50 puzzles per difficulty. Levels 1–5 stay easy (no assumption).
 * Levels 6–50 require an assumption. Normal takes the shallowest ones,
 * hard the next band, and ultra the two-step puzzles.
 *
 *   npx tsx scripts/select-fifty.ts
 */
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { canonicalKey } from "../src/game/canonical.ts";
import { arrangeLevels, orderProblems } from "../src/game/order.ts";
import type { Scores } from "../src/game/evaluate.ts";
import type { Difficulty, Puzzle } from "../src/game/types.ts";

const root = resolve(import.meta.dirname, "..");
const data = resolve(root, "src/data");

type Scored = { puzzle: Puzzle; scores: Scores; key: string };

const scores = JSON.parse(readFileSync(resolve(data, "level-scores.json"), "utf8")) as Record<string, Scores>;
const seen = new Set<string>();

function load(difficulty: Difficulty): Scored[] {
  const puzzles = JSON.parse(readFileSync(resolve(data, `puzzles-${difficulty}.json`), "utf8")) as Puzzle[];
  return puzzles.map((puzzle) => ({
    puzzle,
    scores: scores[puzzle.id] ?? { difficulty: 0, fun: 0, substance: 0, tier: "unsolved" },
    key: canonicalKey(puzzle),
  }));
}

function take(pool: Scored[], count: number): Scored[] {
  const sorted = [...pool].sort(
    (a, b) => a.scores.substance - b.scores.substance || a.scores.difficulty - b.scores.difficulty || a.puzzle.size - b.puzzle.size || a.key.localeCompare(b.key),
  );
  const picked: Scored[] = [];
  for (const row of sorted) {
    if (picked.length >= count) break;
    if (seen.has(row.key)) continue;
    if (row.scores.tier === "unsolved") continue;
    seen.add(row.key);
    picked.push(row);
  }
  if (picked.length < count) throw new Error(`needed ${count}, found ${picked.length}`);
  return picked;
}

const normalAll = load("normal");
const hardAll = load("hard");
const ultraAll = load("ultra");

const normalEasy = take(
  normalAll.filter((row) => ["normal-1", "normal-2", "normal-3", "normal-4", "normal-5"].includes(row.puzzle.id)),
  5,
);
const hardLocks = hardAll.filter((row) => row.scores.tier === "lock");
const hardWide = take(
  hardLocks.filter((row) => row.puzzle.size === 11),
  1,
);
const hardEasy = [...take(hardLocks.filter((row) => row.puzzle.size <= 9), 4), ...hardWide];
const ultraEasy = take(
  ultraAll.filter((row) => row.scores.tier === "singles" && row.puzzle.givens.length === 0),
  5,
);

const contra = [...hardAll, ...ultraAll].filter((row) => row.scores.tier === "contra");
const normalAssume = arrangeLevels(take(contra, 45));
const hardAssume = arrangeLevels(take(contra, 45));
const size11 = hardAssume.findIndex((row) => row.puzzle.size === 11);
if (size11 > 14) {
  const [wide] = hardAssume.splice(size11, 1);
  hardAssume.unshift(wide!);
} else if (size11 < 0) {
  const extra = take(
    contra.filter((row) => row.puzzle.size === 11),
    1,
  );
  hardAssume.unshift(extra[0]!);
  hardAssume.pop();
}
const nestedPool = take(
  ultraAll.filter((row) => row.scores.tier === "nested"),
  45,
);
const nestedLow = nestedPool
  .filter((row) => row.scores.substance < 93)
  .sort((a, b) => a.scores.substance - b.scores.substance || a.scores.difficulty - b.scores.difficulty);
const nestedHigh = nestedPool
  .filter((row) => row.scores.substance >= 93)
  .sort((a, b) => a.scores.difficulty - b.scores.difficulty || a.key.localeCompare(b.key));
// Levels 6–9 sit outside the substance bands. The first band starts at level 10,
// so the easier nested puzzles go there and the later bands stay higher.
// Level 12 stays an 11×11.
const nested: Scored[] = [];
const later = [...nestedHigh];
const sooner = [...nestedLow];
const level12 = later.find((row) => row.puzzle.size === 11) ?? sooner.find((row) => row.puzzle.size === 11);
if (!level12) throw new Error("no 11x11 nested puzzle");
for (let index = 0; index < 45; index += 1) {
  if (index === 6) {
    nested.push(level12);
    continue;
  }
  const source = index >= 4 && index < 14 && sooner.length > 0 ? sooner : later.length > 0 ? later : sooner;
  const pick = source.find((row) => row !== level12) ?? source[0];
  if (!pick) throw new Error("ran out of nested puzzles");
  source.splice(source.indexOf(pick), 1);
  nested.push(pick);
}

const packs: Record<Difficulty, Scored[]> = {
  normal: [...normalEasy, ...normalAssume],
  hard: [...hardEasy, ...hardAssume],
  ultra: [...ultraEasy, ...nested],
};

for (const difficulty of ["normal", "hard", "ultra"] as const) {
  const problems = orderProblems(packs[difficulty]);
  if (problems.length > 0) {
    console.error(difficulty, problems.slice(0, 8).join("\n"));
    throw new Error(`${difficulty} order failed`);
  }
}

const archive = resolve(data, "catalog-v3.json");
if (!existsSync(archive)) copyFileSync(resolve(data, "catalog-index.json"), archive);

const index: { id: string; difficulty: string; level: number; size: number; hash: string }[] = [];
const table: Record<string, Scores> = {};
const quota = new Map<string, number>();
for (const difficulty of ["normal", "hard", "ultra"] as const) {
  const puzzles = packs[difficulty].map((row, level) => {
    const puzzle: Puzzle = { ...row.puzzle, id: `${difficulty}-${level + 1}`, difficulty, level: level + 1 };
    table[puzzle.id] = row.scores;
    const key = `${difficulty}:${puzzle.size}:${puzzle.givens.length}:${row.scores.tier}`;
    quota.set(key, (quota.get(key) ?? 0) + 1);
    index.push({ id: puzzle.id, difficulty, level: puzzle.level, size: puzzle.size, hash: canonicalKey(puzzle) });
    return puzzle;
  });
  writeFileSync(resolve(data, `puzzles-${difficulty}.json`), JSON.stringify(puzzles));
  const easy = packs[difficulty].slice(0, 5).map((row) => row.scores.tier);
  const rest = packs[difficulty].slice(5);
  const substances = rest.map((row) => row.scores.substance);
  console.log(
    difficulty,
    "easy",
    easy.join(","),
    "assume",
    rest[0]?.scores.tier,
    "substance",
    Math.min(...substances),
    "-",
    Math.max(...substances),
    "sizes",
    [...new Set(packs[difficulty].map((row) => row.puzzle.size))].join(","),
  );
}

writeFileSync(resolve(data, "catalog-index.json"), JSON.stringify(index));
writeFileSync(resolve(data, "level-scores.json"), JSON.stringify(table));

const bands = [...quota.entries()].map(([key, count]) => {
  const [difficulty, size, givens, tier] = key.split(":");
  const levels = index.filter((item) => {
    const score = table[item.id]!;
    return item.difficulty === difficulty && item.size === Number(size) && score.tier === tier;
  });
  return { difficulty, size: Number(size), givens: Number(givens), tier, count, levels: compress(levels.map((item) => item.level)) };
});

const profile = {
  pack: "fifty",
  stamp: "fifty",
  generatedAt: new Date().toISOString(),
  elapsedMs: 0,
  catalogElapsedMs: null,
  total: 150,
  funMin: { singles: 36, lock: 58, contra: 76, nested: 87 },
  bands,
};
writeFileSync(resolve(data, "difficulty-profile.json"), `${JSON.stringify(profile, null, 2)}\n`);

const quotaLines = [...quota.entries()]
  .map(([key, count]) => {
    const [difficulty, size, givens, tier] = key.split(":");
    return `  { difficulty: "${difficulty}", size: ${size}, givens: ${givens}, tier: "${tier}", count: ${count} },`;
  })
  .join("\n");
writeFileSync(
  resolve(root, "src/game/quotas.ts"),
  `import type { Difficulty } from "./types.ts";
import type { Tier } from "./rate.ts";

/** 50 puzzles per difficulty. Levels 1–5 are easy. The rest require an assumption. */
export type Quota = {
  difficulty: Difficulty;
  size: number;
  givens: number;
  tier: Exclude<Tier, "unsolved">;
  count: number;
};

export const QUOTAS: Quota[] = [
${quotaLines}
];

export function quotaTotal(): number {
  return QUOTAS.reduce((sum, quota) => sum + quota.count, 0);
}
`,
);
console.log("wrote 150 puzzles");

function compress(levels: number[]): string {
  if (levels.length === 0) return "-";
  const sorted = [...levels].sort((a, b) => a - b);
  const parts: string[] = [];
  let start = sorted[0]!;
  let prev = sorted[0]!;
  for (const level of sorted.slice(1)) {
    if (level === prev + 1) {
      prev = level;
      continue;
    }
    parts.push(start === prev ? `${start}` : `${start}-${prev}`);
    start = prev = level;
  }
  parts.push(start === prev ? `${start}` : `${start}-${prev}`);
  return parts.join(",");
}
