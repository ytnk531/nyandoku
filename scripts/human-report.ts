import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { HUMAN_LABEL, HUMAN_TIER, summarizeHuman, traceHuman, type HumanTechnique } from "../src/game/human.ts";
import type { Difficulty, Puzzle } from "../src/game/types.ts";

// Re-solves the pack with the human-order solver and writes docs/human-techniques.md.
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const NAMES: Record<Difficulty, string> = { normal: "通常", hard: "ハード", ultra: "超難問" };
const TIER_NAME: Record<string, string> = { singles: "単独", lock: "1列そろい", contra: "一手の仮定", nested: "二段の仮定" };
const scores = JSON.parse(readFileSync(resolve(root, "src/data/level-scores.json"), "utf8")) as Record<string, { tier: string }>;
const ORDER = (Object.keys(HUMAN_TIER) as HumanTechnique[]).filter((t) => t !== "memo");

const lines: string[] = [];
const out = (line = "") => lines.push(line);

out("# 人の手筋で解き直した結果");
out();
out("`npx tsx scripts/human-report.ts` が書き出す。`src/game/human.ts` の解き手で、今の150問を解き直した。");
out("この解き手は人が使う順に手を探す。メモ、単独、1列そろい、色ふさぎ、2色の数え上げ、3色以上の数え上げ、短い仮置き、長い仮置き、仮置きの中の仮置きの順。");
out("難しさと楽しさの点数（`src/game/human-score.ts`）と `npm run check` は、この解き手を使う。「今の段」の列は、ポイントに使う `deduce.ts` の段。");
out();
out("## 手筋の意味");
out();
out("| 手筋 | 中身 |");
out("| --- | --- |");
out("| 色ふさぎ | そのマスに置くと、どこかの行・列・色の候補を全部ふさぐ。だから×。2マスやL字の領域の両脇が消える形も、ここに入る |");
out("| 2色の数え上げ | 2色の候補が2行（2列）に収まる。その2行の別の色は×。2行の候補が2色に収まるときも同じ |");
out("| 3色以上の数え上げ | 同じことを3〜5色で |");
out(`| 短い仮置き | 置いてみて、単独とロックだけで、ねこ2匹以内のうちに矛盾する |`);
out("| 長い仮置き | 矛盾までにねこが3匹以上要る |");
out("| 仮置きの中の仮置き | 仮置きの途中で、もう一度仮置きが要る |");
out();

for (const difficulty of ["normal", "hard", "ultra"] as const) {
  const puzzles = (JSON.parse(readFileSync(resolve(root, `src/data/puzzles-${difficulty}.json`), "utf8")) as Puzzle[]).sort((a, b) => a.level - b.level);
  const rows = puzzles.map((puzzle) => ({ puzzle, summary: summarizeHuman(traceHuman(puzzle)) }));
  const later = rows.filter((row) => row.puzzle.level >= 6);
  out(`## ${NAMES[difficulty]}`);
  out();
  out("6問目以降で、いちばん難しい手筋ごとの問題数。");
  out();
  out("| いちばん難しい手筋 | 問数 |");
  out("| --- | ---: |");
  for (const technique of ORDER) {
    const count = later.filter((row) => row.summary.hardest === technique).length;
    if (count > 0) out(`| ${HUMAN_LABEL[technique]} | ${count} |`);
  }
  out();
  out("| レベル | 大きさ | 今の段 | 人の手筋でいちばん難しい手 | 数え上げの最大 | 山場 | 一本道の山場 | 単調な最長 |");
  out("| ---: | ---: | --- | --- | ---: | ---: | ---: | ---: |");
  for (const { puzzle, summary } of rows) {
    const tier = scores[puzzle.id]?.tier ?? "";
    const hardest = summary.hardest ? HUMAN_LABEL[summary.hardest] : "—";
    out(`| ${puzzle.level} | ${puzzle.size} | ${TIER_NAME[tier] ?? tier} | ${summary.solved ? hardest : "解けない"} | ${summary.widestCount || ""} | ${summary.climaxes} | ${summary.bottlenecks} | ${summary.longestEasyRun} |`);
  }
  out();
}

out("## 列の意味");
out();
out("- 山場: 数え上げか仮置きのあと、次の山場までにねこが2匹以上決まった回数。");
out("- 一本道の山場: 数え上げか仮置きで、その時点でその手が1つしかなかった回数。見つけにくい。");
out("- 単調な最長: 単独とメモだけが続いた最長の手数。");

writeFileSync(resolve(root, "docs/human-techniques.md"), `${lines.join("\n")}\n`);
console.log("wrote docs/human-techniques.md");
