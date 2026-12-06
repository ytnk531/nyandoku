/**
 * Play-time KPI report: predicted first-clear time per ladder level, where the ladder risks
 * losing players, and a simulated population's survival and minutes per player.
 * `npx tsx scripts/kpi-report.ts` prints it; `--write` refreshes docs/kpi-model.md.
 * Pass exported play logs (`npx tsx scripts/kpi-report.ts log1.json log2.json`) to set real
 * clear times beside the predictions and get the scale that fits them.
 * See docs/kpi.md for the KPI tree this feeds.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CHAPTER_LABEL, CHAPTERS, type Chapter } from "../src/game/chapters.ts";
import { humanEffort } from "../src/game/human-score.ts";
import { traceHuman } from "../src/game/human.ts";
import { fmt, ladderFlags, predictSeconds, simulate, TIME_BAND, type LevelRow } from "../src/game/playtime.ts";
import type { Puzzle } from "../src/game/types.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const puzzles = new Map<string, Puzzle>();
for (const pack of ["normal", "hard", "ultra"]) for (const p of JSON.parse(readFileSync(resolve(root, `src/data/puzzles-${pack}.json`), "utf8")) as Puzzle[]) puzzles.set(p.id, p);
const ladder = JSON.parse(readFileSync(resolve(root, "src/data/ladder.json"), "utf8")) as { id: string; chapter: Chapter }[];

export const rows: LevelRow[] = ladder.map(({ id, chapter }) => {
  const puzzle = puzzles.get(id)!;
  const trace = traceHuman(puzzle);
  return { id, chapter, size: puzzle.size, effort: humanEffort(puzzle, trace), seconds: predictSeconds(puzzle, trace) };
});

const out: string[] = [];
const say = (line = "") => out.push(line);
const pct = (x: number) => `${Math.round(x * 100)}%`;
const wipe = simulate(rows, { wipeOnGameOver: true });
const keep = simulate(rows, { wipeOnGameOver: false });

say("# 遊ぶ時間のモデル（自動生成）");
say();
say("`npx tsx scripts/kpi-report.ts --write` が書き出す。考え方と目標は docs/kpi.md。数字はすべて仮定から出した予測で、試遊の記録で直す。");
say();
say("## 章ごと");
say();
say("| 章 | レベル | 1問の予測（中央） | 目標の帯 | 章の合計 | たどり着く人 | 章を終える人 |");
say("| --- | ---: | ---: | --- | ---: | ---: | ---: |");
let start = 0;
for (const chapter of CHAPTERS) {
  const inChapter = rows.filter((r) => r.chapter === chapter);
  const secs = inChapter.map((r) => r.seconds).sort((a, b) => a - b);
  const total = secs.reduce((a, b) => a + b, 0);
  const end = start + inChapter.length - 1;
  const [lo, hi] = TIME_BAND[chapter];
  say(`| ${CHAPTER_LABEL[chapter]} | ${start + 1}〜${end + 1} | ${fmt(secs[Math.floor(secs.length / 2)]!)} | ${fmt(lo)}〜${fmt(hi)} | ${(total / 3600).toFixed(1)}時間 | ${pct(keep.reach[start]!)} | ${pct(keep.clear[end]!)} |`);
  start = end + 1;
}
say();
say(`全150レベルの予測合計: ${(rows.reduce((a, r) => a + r.seconds, 0) / 3600).toFixed(1)}時間（ふつうの速さの人が全部解いた場合の上限）`);
say();
say("## 1人あたりの遊ぶ時間（シミュレーション、4000人）");
say();
say("| ルール | 1人あたり | 10面に届く | 22面に届く | 84面に届く | 150面を終える | やめた理由（もどかしさ / 退屈 / その他） |");
say("| --- | ---: | ---: | ---: | ---: | ---: | --- |");
for (const [label, r] of [["ゲームオーバーで盤面が消える", wipe], ["ゲームオーバーでも盤面を残す", keep]] as const) {
  say(`| ${label} | ${Math.round(r.minutesPerPlayer)}分 | ${pct(r.reach[9]!)} | ${pct(r.reach[21]!)} | ${pct(r.reach[83]!)} | ${pct(r.quitBy.finished)} | ${pct(r.quitBy.frustration)} / ${pct(r.quitBy.boredom)} / ${pct(r.quitBy.base)} |`);
}
say();
say("## 離れやすいところ");
say();
const flags = ladderFlags(rows);
const label = { spike: "急な山", "no-rest": "休みなしの上り", "band-low": "帯より短い", "band-high": "帯より長い" } as const;
if (flags.length === 0) say("なし");
else {
  say("| レベル | 問題 | 種類 | 内容 |");
  say("| ---: | --- | --- | --- |");
  for (const f of flags) say(`| ${f.step} | ${f.id} | ${label[f.kind]} | ${f.detail} |`);
}
say();
say("## レベルごと");
say();
say("| レベル | 章 | 問題 | 大きさ | 探す量 | 予測 | たどり着く人 | 1人あたりの分 |");
say("| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: |");
rows.forEach((r, i) => say(`| ${i + 1} | ${CHAPTER_LABEL[r.chapter]} | ${r.id} | ${r.size} | ${r.effort.toFixed(1)} | ${fmt(r.seconds)} | ${pct(keep.reach[i]!)} | ${keep.minutesByLevel[i]!.toFixed(1)} |`));

const logs = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
if (logs.length > 0) {
  type Attempt = { puzzleId: string; outcome?: string; clearMs?: number; events: [number, string, unknown?][] };
  const times = new Map<string, number[]>();
  const quits = new Map<string, number>();
  for (const file of logs) {
    const data = JSON.parse(readFileSync(file, "utf8")) as { attempts: Attempt[] };
    for (const a of data.attempts) {
      if (a.puzzleId.startsWith("daily-")) continue;
      if (a.outcome === "clear" && a.clearMs) times.set(a.puzzleId, [...(times.get(a.puzzleId) ?? []), a.clearMs / 1000]);
      if (!a.outcome) quits.set(a.puzzleId, (quits.get(a.puzzleId) ?? 0) + 1);
    }
  }
  say();
  say("## 遊んだ記録との比べ");
  say();
  say("| レベル | 問題 | 予測 | 実際（中央） | 実際÷予測 | クリア | 途中でやめた挑戦 |");
  say("| ---: | --- | ---: | ---: | ---: | ---: | ---: |");
  const ratios: number[] = [];
  rows.forEach((r, i) => {
    const t = times.get(r.id);
    const q = quits.get(r.id) ?? 0;
    if (!t && q === 0) return;
    const med = t ? [...t].sort((a, b) => a - b)[Math.floor(t.length / 2)]! : null;
    if (med) ratios.push(med / r.seconds);
    say(`| ${i + 1} | ${r.id} | ${fmt(r.seconds)} | ${med ? fmt(med) : ""} | ${med ? (med / r.seconds).toFixed(2) : ""} | ${t?.length ?? 0} | ${q} |`);
  });
  if (ratios.length > 0) {
    const sorted = [...ratios].sort((a, b) => a - b);
    say();
    say(`実際÷予測の中央: ${sorted[Math.floor(sorted.length / 2)]!.toFixed(2)}（${ratios.length}面）。1から大きく離れていたら src/game/playtime.ts の係数を直す。`);
  }
}

const text = out.join("\n") + "\n";
if (process.argv.includes("--write")) writeFileSync(resolve(root, "docs/kpi-model.md"), text);
else process.stdout.write(text);
