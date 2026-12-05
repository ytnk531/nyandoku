/**
 * Compare puzzle generators on one shared clock and seed.
 *
 *   npx tsx scripts/gen/tournament.ts
 *   TOURNAMENT_MS=8000 npx tsx scripts/gen/tournament.ts
 *
 * Writes docs/generator-tournament.md and docs/generator-tournament/.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { canonicalKey } from "../../src/game/canonical.ts";
import { isThoughtful, measurePuzzle, regionShape, type Opening } from "../../src/game/opening.ts";
import type { Difficulty, Puzzle } from "../../src/game/types.ts";
import { BLEND, CRAFT, GENERATORS } from "./generators.ts";
import { renderBoard } from "./render-board.ts";
import type { Generator } from "./types.ts";

const root = resolve(import.meta.dirname, "../..");
const outDir = resolve(root, "docs/generator-tournament");
const budgetMs = Number(process.env.TOURNAMENT_MS ?? 8000);
const SEED = 20261206;

const BRIEFS: { difficulty: Difficulty; size: number; givens: number; minRegion: number }[] = [
  { difficulty: "normal", size: 8, givens: 1, minRegion: 3 },
  { difficulty: "hard", size: 9, givens: 1, minRegion: 4 },
  { difficulty: "ultra", size: 11, givens: 0, minRegion: 4 },
];

type Sample = {
  puzzle: Puzzle;
  opening: Opening;
  tiny: number;
  straight: number;
  min: number;
  thoughtful: boolean;
  key: string;
};

type Row = {
  id: string;
  difficulty: Difficulty;
  attempts: number;
  made: number;
  passed: number;
  perSecond: number;
  diversity: number;
  instant: number;
  logic: number;
  human: number;
  tiny: number;
  straight: number;
  tier: string;
  score: number;
  sample: Sample | null;
};

function runOne(generator: Generator, brief: (typeof BRIEFS)[number], seedStart: number, score: (row: Row, measured: number) => number = scoreRow): Row {
  const started = Date.now();
  let seed = seedStart;
  let attempts = 0;
  const made: Puzzle[] = [];
  while (Date.now() - started < budgetMs) {
    attempts += 1;
    const puzzle = generator.generate({ ...brief, seed });
    seed += 1;
    if (puzzle) made.push(puzzle);
    if (attempts > 20000) break;
  }
  const elapsed = Math.max(1, Date.now() - started);
  const measured = made.slice(0, 8).map((puzzle) => {
    const opening = measurePuzzle(puzzle);
    const shape = regionShape(puzzle.size, puzzle.regions);
    return {
      puzzle,
      opening,
      tiny: shape.tiny,
      straight: shape.shortStraight,
      min: shape.min,
      thoughtful: isThoughtful(puzzle, opening, shape, brief.minRegion),
      key: canonicalKey(puzzle),
    } satisfies Sample;
  });
  const keys = new Set(measured.map((item) => item.key));
  const mean = (pick: (item: Sample) => number) => (measured.length === 0 ? 0 : measured.reduce((sum, item) => sum + pick(item), 0) / measured.length);
  const passed = measured.filter((item) => item.thoughtful).length;
  const row: Row = {
    id: generator.id,
    difficulty: brief.difficulty,
    attempts,
    made: made.length,
    passed,
    perSecond: made.length / (elapsed / 1000),
    diversity: measured.length === 0 ? 0 : keys.size / measured.length,
    instant: mean((item) => item.opening.instantCats),
    logic: mean((item) => item.opening.logicCats),
    human: mean((item) => item.opening.human),
    tiny: mean((item) => item.tiny),
    straight: mean((item) => item.straight),
    tier: majority(measured.map((item) => item.opening.tier)),
    score: 0,
    sample: measured.find((item) => item.thoughtful) ?? measured[0] ?? null,
  };
  row.score = score(row, measured.length);
  return row;
}

/** Speed of boards that fail the rules stops adding points after 4 per second. */
function scoreCapped(row: Row, measured: number): number {
  const n = Math.max(1, measured);
  return (
    (row.passed / n) * 200 +
    row.human / 8 +
    row.diversity * 12 +
    Math.min(row.perSecond, 4) -
    row.logic * 3 -
    row.instant * 25 -
    row.tiny * 20 -
    row.straight * 8
  );
}

function scoreRow(row: Row, measured: number): number {
  const n = Math.max(1, measured);
  return (
    (row.passed / n) * 120 +
    row.human / 8 +
    row.diversity * 12 +
    row.perSecond -
    row.logic * 3 -
    row.instant * 25 -
    row.tiny * 20 -
    row.straight * 8
  );
}

function majority(values: string[]): string {
  if (values.length === 0) return "—";
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]![0];
}

function table(rows: Row[]): string {
  const header = "| 方法 | 難易度 | 試行 | 成立 | 合格 | 秒あたり | 即決 | 仮置きなし | 1・2マス | 短い直線 | 人間 | 段 | 多様性 | 点 |";
  const line = "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: |";
  const body = rows.map(
    (row) =>
      `| ${row.id} | ${row.difficulty} | ${row.attempts} | ${row.made} | ${row.passed} | ${row.perSecond.toFixed(2)} | ${row.instant.toFixed(1)} | ${row.logic.toFixed(1)} | ${row.tiny.toFixed(1)} | ${row.straight.toFixed(1)} | ${row.human.toFixed(0)} | ${row.tier} | ${row.diversity.toFixed(2)} | ${row.score.toFixed(1)} |`,
  );
  return [header, line, ...body].join("\n");
}

function totals(rows: Row[]): Map<string, number> {
  const sums = new Map<string, number>();
  for (const row of rows) sums.set(row.id, (sums.get(row.id) ?? 0) + row.score);
  return sums;
}

function bestId(sums: Map<string, number>): string {
  return [...sums.entries()].sort((a, b) => b[1] - a[1])[0]![0];
}

function currentBaseline(): Row[] {
  const rows: Row[] = [];
  for (const brief of BRIEFS) {
    const pack = JSON.parse(readFileSync(resolve(root, `src/data/puzzles-${brief.difficulty}.json`), "utf8")) as Puzzle[];
    const picked = pack.filter((puzzle) => puzzle.level >= 6).slice(0, 8);
    const measured = picked.map((puzzle) => {
      const opening = measurePuzzle(puzzle);
      const shape = regionShape(puzzle.size, puzzle.regions);
      return { opening, tiny: shape.tiny, straight: shape.shortStraight, thoughtful: isThoughtful(puzzle, opening, shape, brief.minRegion) };
    });
    const mean = (pick: (item: (typeof measured)[number]) => number) => measured.reduce((sum, item) => sum + pick(item), 0) / measured.length;
    const row: Row = {
      id: "現行",
      difficulty: brief.difficulty,
      attempts: picked.length,
      made: picked.length,
      passed: measured.filter((item) => item.thoughtful).length,
      perSecond: 0,
      diversity: 1,
      instant: mean((item) => item.opening.instantCats),
      logic: mean((item) => item.opening.logicCats),
      human: mean((item) => item.opening.human),
      tiny: mean((item) => item.tiny),
      straight: mean((item) => item.straight),
      tier: majority(measured.map((item) => item.opening.tier)),
      score: 0,
      sample: null,
    };
    row.score = scoreRow(row, measured.length);
    rows.push(row);
  }
  return rows;
}

if (process.env.TOURNAMENT_ROUND === "3") {
  const previous = JSON.parse(readFileSync(resolve(outDir, "results.json"), "utf8")) as { winner2?: string };
  const prior = previous.winner2 ?? "blend";
  const priorGen = [...GENERATORS, BLEND, CRAFT].find((item) => item.id === prior) ?? BLEND;
  const round3gens = [priorGen, CRAFT].filter((item, index, list) => list.findIndex((other) => other.id === item.id) === index);
  const round3: Row[] = [];
  for (const generator of round3gens) {
    for (const [index, brief] of BRIEFS.entries()) {
      process.stderr.write(`round3 ${generator.id} ${brief.difficulty} …\n`);
      round3.push(runOne(generator, brief, SEED + 900_000 + index * 100_000, scoreCapped));
    }
  }
  const sums3 = totals(round3);
  const winner3 = bestId(sums3);
  mkdirSync(outDir, { recursive: true });
  const freshImages: string[] = [];
  for (const row of round3) {
    if (!row.sample) continue;
    const name = `${row.id}-${row.difficulty}.png`;
    await renderBoard(row.sample.puzzle, resolve(outDir, name));
    freshImages.push(name);
  }
  const priorScore = (sums3.get(prior) ?? 0).toFixed(1);
  const craftScore = (sums3.get("craft") ?? 0).toFixed(1);
  const section = `## ラウンド3

合格しない問題を大量に出すと、秒あたりの点だけで勝ってしまう。このラウンドは秒あたりを 4 で頭打ちにし、合格率を主な点にした。blend の領域の直しに、最小サイズへ戻す手順と、超難問ではもう一段の仮置きが要るまで境界を動かす手順を足したのが craft。

${table(round3)}

合計点: ${[...sums3.entries()].map(([id, score]) => `${id} ${score.toFixed(1)}`).join("、")}。

ラウンド3の勝者は **${winner3}**。前回の勝者 ${prior} は ${priorScore}、craft は ${craftScore}。

${[...new Set(freshImages)].map((name) => `![${name}](generator-tournament/${name})`).join("\n\n")}
`;
  const mdPath = resolve(root, "docs/generator-tournament.md");
  const existing = readFileSync(mdPath, "utf8");
  const updated = existing.includes("## ラウンド3")
    ? existing.replace(/## ラウンド3[\s\S]*?(?=\n## 代表盤面)/, section)
    : existing.replace("## 代表盤面", `${section}\n## 代表盤面`);
  const withIdea = updated.includes("**craft**")
    ? updated
    : updated.replace("人間らしい解き手は", `- **craft** — ${CRAFT.idea}\n\n人間らしい解き手は`);
  writeFileSync(mdPath, withIdea);
  writeFileSync(resolve(outDir, "results.json"), JSON.stringify({ ...previous, round3, winner3 }, null, 2));
  console.log(`winner3 ${winner3} prior ${prior} ${priorScore} craft ${craftScore}`);
  process.exit(0);
}

const round1: Row[] = [];
for (const generator of GENERATORS) {
  for (const [index, brief] of BRIEFS.entries()) {
    process.stderr.write(`${generator.id} ${brief.difficulty} …\n`);
    round1.push(runOne(generator, brief, SEED + index * 100_000));
  }
}
const sums1 = totals(round1);
const winner1 = bestId(sums1);
const ordered = [...sums1.entries()].sort((a, b) => b[1] - a[1]);
const second = ordered[1]?.[0] ?? winner1;
const round2gens = [GENERATORS.find((item) => item.id === winner1)!, GENERATORS.find((item) => item.id === second)!, BLEND].filter(
  (item, index, list) => list.findIndex((other) => other.id === item.id) === index,
);

const round2: Row[] = [];
for (const generator of round2gens) {
  for (const [index, brief] of BRIEFS.entries()) {
    process.stderr.write(`round2 ${generator.id} ${brief.difficulty} …\n`);
    round2.push(runOne(generator, brief, SEED + 500_000 + index * 100_000));
  }
}
const sums2 = totals(round2);
const winner2 = bestId(sums2);
const baseline = currentBaseline();

mkdirSync(outDir, { recursive: true });
const images: string[] = [];
for (const row of [...round1, ...round2]) {
  if (!row.sample) continue;
  const name = `${row.id}-${row.difficulty}.png`;
  await renderBoard(row.sample.puzzle, resolve(outDir, name));
  images.push(name);
}

const ideas = [...GENERATORS, BLEND].map((item) => `- **${item.id}** — ${item.idea}`).join("\n");
const imageList = [...new Set(images)].map((name) => `![${name}](generator-tournament/${name})`).join("\n\n");
const md = `# 問題生成の品評会

種は ${SEED}。各方法は難易度ごとに ${budgetMs / 1000} 秒。盤面は現状の大きさに合わせ、通常 8×8、ハード 9×9、超難問 11×11 で比べた。点は高いほどよい。合格は、1・2マスの領域がなく、4マス以下の直線領域がなく、開始時の即決がゼロで、仮置きなしに確定するねこが上限以下（通常・ハードは半数以下、超難問は3匹以下）、そして通常・ハードは1段以上、超難問は2段の仮置きが要ること。

1・2マスの数は「ひと目で決まる塊」の指標。即決は、単純規則だけで開始直後に置けるねこの数。

## 考え方

${ideas}

人間らしい解き手は、人が使う順（1マスに決まる、線がそろう、隣を消す、そのあと仮置き）に手を進め、手の重みを足す。仮置きは一段9、その中のもう一段はさらに6を足す。これが主な難しさの点数（表の「人間」）です。

本家の問題データはこのリポジトリにない。参考にできるのは画面の画像だけで、指標の分布は並べられない。代わりに、いま入っている問題の6問目以降を同じ指標で測った。

## ラウンド1

${table([...round1, ...baseline])}

合計点: ${[...sums1.entries()].map(([id, score]) => `${id} ${score.toFixed(1)}`).join("、")}。

このラウンドの勝者は **${winner1}**。

## ラウンド2

勝者 ${winner1} と次点 ${second} に、両方の手順を足した blend を同じ予算でもう一度比べた。

${table(round2)}

合計点: ${[...sums2.entries()].map(([id, score]) => `${id} ${score.toFixed(1)}`).join("、")}。

ラウンド2の勝者は **${winner2}**。前回の勝者 ${winner1} の合計は ${(sums2.get(winner1) ?? 0).toFixed(1)}、blend は ${(sums2.get("blend") ?? 0).toFixed(1)}。

## 代表盤面

黒丸は答えのねこ。領域の色はゲームと同じ並び。

${imageList}

## 再実行

\`\`\`bash
npx tsx scripts/gen/tournament.ts
TOURNAMENT_MS=8000 npx tsx scripts/gen/tournament.ts
\`\`\`

## プレイヤー評価との照合

クリア後の GOOD / ふつう / BAD は、問題の安定ID（指紋）を鍵にしてセーブに残る。集計ファイル \`src/data/feedback-summary.json\` に件数が入ったら、次で指標と並べる。ファイルが空のあいだは何も出さない。

\`\`\`bash
npx tsx scripts/gen/join-ratings.ts
\`\`\`

照合できる指標は、仮置きの段、仮置きなしで確定するねこの数、開始時の即決、1・2マスの領域、短い直線、人間の解き手の点数。BAD が即決や小さい領域に偏るかを、後からこの表で見る。
`;

writeFileSync(resolve(root, "docs/generator-tournament.md"), md);
writeFileSync(resolve(outDir, "results.json"), JSON.stringify({ seed: SEED, budgetMs, round1, round2, winner1, winner2 }, null, 2));
console.log(`winner1 ${winner1} winner2 ${winner2}`);
