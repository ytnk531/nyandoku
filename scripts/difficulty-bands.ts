import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { scorePuzzle } from "../src/game/evaluate.ts";
import type { Tier } from "../src/game/rate.ts";
import type { Difficulty, Puzzle } from "../src/game/types.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const BAND = 50;
const HEFTY = 70;
const NAMES: Record<Difficulty, string> = { normal: "通常", hard: "ハード", ultra: "超難問" };
const TIERS = ["singles", "lock", "contra", "nested"] as const;
const TIER_NAME: Record<(typeof TIERS)[number], string> = {
  singles: "単独",
  lock: "1列そろい",
  contra: "一手の仮定",
  nested: "二段の仮定",
};

type Row = { level: number; difficulty: number; substance: number; tier: Tier };

const packs = (["normal", "hard", "ultra"] as const).map((difficulty) => {
  const puzzles = JSON.parse(readFileSync(resolve(root, `src/data/puzzles-${difficulty}.json`), "utf8")) as Puzzle[];
  return puzzles
    .slice()
    .sort((a, b) => a.level - b.level)
    .map((puzzle) => {
      const scores = scorePuzzle(puzzle);
      return { puzzle, scores };
    });
});

const table: Record<string, { difficulty: number; substance: number; tier: Tier }> = {};
for (const rows of packs) {
  for (const row of rows) {
    table[row.puzzle.id] = {
      difficulty: row.scores.difficulty,
      substance: row.scores.substance,
      tier: row.scores.tier,
    };
  }
}
writeFileSync(resolve(root, "src/data/level-scores.json"), `${JSON.stringify(table)}\n`);

const lines: string[] = [];
lines.push("# 難しさと解きごたえの帯");
lines.push("");
lines.push("開発とステージングのレベル一覧は、番号の横に難しさ、解きごたえ、ソルバーの段を出します。本番のビルドにはその表示を出しません。解放はどの環境でも、最初の10問と、10問クリアごとの次の10問です。点数の定義は `docs/evaluation.md` です。");
lines.push("");
lines.push("帯は50レベルごとです。中央値は整数に丸めています。解きごたえ70以上は、本家ハードの中央値77に届き始める本数として数えています。");
lines.push("");

for (const rows of packs) {
  const difficulty = rows[0]?.puzzle.difficulty ?? "normal";
  const rated = rows.map((row) => ({
    level: row.puzzle.level,
    difficulty: row.scores.difficulty,
    substance: row.scores.substance,
    tier: row.scores.tier,
  }));
  lines.push(`## ${NAMES[difficulty]}（${rated.length}問）`);
  lines.push("");
  lines.push(tableFor(rated));
  lines.push("");
  lines.push(readBand(NAMES[difficulty], rated));
  lines.push("");
}

lines.push("## 全体");
lines.push("");
const all = packs.flatMap((rows) =>
  rows.map((row) => ({
    level: row.puzzle.level,
    difficulty: row.scores.difficulty,
    substance: row.scores.substance,
    tier: row.scores.tier,
  })),
);
const hefty = all.filter((row) => row.substance >= HEFTY).length;
const nested = all.filter((row) => row.tier === "nested").length;
lines.push(`150問のうち、解きごたえ70以上は ${hefty} 問、二段の仮定は ${nested} 問です。各難易度の1–5は仮定なし、6–50は仮定が要ります。通常の仮定は一手、超難問の仮定は二段です。`);
lines.push("");

writeFileSync(resolve(root, "docs/difficulty-bands.md"), lines.join("\n"));
console.log(`wrote level-scores.json (${Object.keys(table).length}) and docs/difficulty-bands.md`);

function tableFor(rows: Row[]): string {
  const header = `| レベル | 問数 | 単独 | ロック | 一手の仮定 | 二段の仮定 | 難しさの中央 | 解きごたえの中央 | 70以上 |`;
  const rule = `| --- | --- | --- | --- | --- | --- | --- | --- | --- |`;
  const body = bands(rows).map((band) => {
    const counts = Object.fromEntries(TIERS.map((tier) => [tier, band.rows.filter((row) => row.tier === tier).length]));
    return `| ${band.label} | ${band.rows.length} | ${counts.singles} | ${counts.lock} | ${counts.contra} | ${counts.nested} | ${median(band.rows.map((row) => row.difficulty))} | ${median(band.rows.map((row) => row.substance))} | ${band.rows.filter((row) => row.substance >= HEFTY).length} |`;
  });
  const allCounts = Object.fromEntries(TIERS.map((tier) => [tier, rows.filter((row) => row.tier === tier).length]));
  body.push(
    `| 全体 | ${rows.length} | ${allCounts.singles} | ${allCounts.lock} | ${allCounts.contra} | ${allCounts.nested} | ${median(rows.map((row) => row.difficulty))} | ${median(rows.map((row) => row.substance))} | ${rows.filter((row) => row.substance >= HEFTY).length} |`,
  );
  return [header, rule, ...body].join("\n");
}

function readBand(name: string, rows: Row[]): string {
  const groups = bands(rows);
  const richest = groups.reduce((best, band) => {
    const count = band.rows.filter((row) => row.substance >= HEFTY).length;
    return count > best.count ? { label: band.label, count } : best;
  }, { label: groups[0]?.label ?? "-", count: -1 });
  const hefty = rows.filter((row) => row.substance >= HEFTY).length;
  const nested = rows.filter((row) => row.tier === "nested").length;
  if (hefty === 0) {
    return `${name}は解きごたえ70以上が0問です。段は${tierPhrase(rows)}で、中央の解きごたえは ${median(rows.map((row) => row.substance))} です。`;
  }
  return `${name}で解きごたえ70以上は ${hefty} 問です。いちばん多い帯は ${richest.label} の ${richest.count} 問。二段の仮定は ${nested} 問です。`;
}

function tierPhrase(rows: Row[]): string {
  return TIERS.filter((tier) => rows.some((row) => row.tier === tier))
    .map((tier) => TIER_NAME[tier])
    .join("と");
}

function bands(rows: Row[]): { label: string; rows: Row[] }[] {
  const last = rows.at(-1)?.level ?? 0;
  const groups: { label: string; rows: Row[] }[] = [];
  for (let start = 1; start <= last; start += BAND) {
    const end = Math.min(last, start + BAND - 1);
    groups.push({
      label: `${start}–${end}`,
      rows: rows.filter((row) => row.level >= start && row.level <= end),
    });
  }
  return groups.filter((group) => group.rows.length > 0);
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid] ?? 0;
  return Math.round(((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2);
}
