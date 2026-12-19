import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { canonicalKey, shortHash } from "../src/game/canonical.ts";
import { EXTRA_ENTRIES, extraEntry } from "../src/game/extra-index.ts";
import { LADDER } from "../src/game/catalog.ts";
import { regionsAreConnected } from "../src/game/generate.ts";
import { scorePuzzle, type Scores } from "../src/game/evaluate.ts";
import { EXTRA_SPEC, HUMAN_FUN_MIN, scoreHuman, specFor, specGap } from "../src/game/human-score.ts";
import { EXTRA2_FROM, EXTRA3_FROM } from "../src/game/chapters.ts";
import { EXTRA_FIRST_STEP, roundOf, sectionIds, sectionLength, SECTIONS } from "../src/game/loops.ts";
import { judge } from "./gen/loop-kinds.ts";
import { EXTRA_FROM, isExtra } from "../src/game/ladder-order.ts";
import { orderProblems, substanceBands } from "../src/game/order.ts";
import { QUOTAS } from "../src/game/quotas.ts";
import type { Difficulty, Puzzle } from "../src/game/types.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
// Charts go to .artifacts/ (gitignored) so a check never dirties the tree.
// `npm run docs:images` sets NYANDOKU_WRITE_DOCS=1 to refresh docs/scores-*.png.
const docs = process.env.NYANDOKU_WRITE_DOCS === "1" ? resolve(root, "docs") : resolve(root, ".artifacts");

type Row = { puzzle: Puzzle; scores: Scores; human: ReturnType<typeof scoreHuman> };

const packs = (["normal", "hard", "ultra"] as const).map((difficulty) => {
  const read = (name: string) => JSON.parse(readFileSync(resolve(root, `src/data/puzzles-${name}.json`), "utf8")) as Puzzle[];
  // 番外 boards (puzzles-extra.json) are normal-201… and checked with the normal pack.
  const puzzles = difficulty === "normal" ? [...read("normal"), ...read("extra"), ...read("extra-2"), ...read("extra-3")] : read(difficulty);
  // Difficulty and fun come from the human-order solver. Substance and tier stay from deduce.ts.
  return puzzles.map((puzzle) => {
    const old = scorePuzzle(puzzle);
    const human = scoreHuman(puzzle);
    return { puzzle, human, scores: { ...old, difficulty: human.difficulty, fun: human.fun } };
  });
});

const problems: string[] = [];
const names: Record<Difficulty, string> = { normal: "通常", hard: "ハード", ultra: "超難問" };

for (const rows of packs) {
  const difficulty = rows[0]?.puzzle.difficulty ?? "normal";
  for (const row of rows) {
    if (!row.human.solved) problems.push(`${row.puzzle.id}: the human-order solver does not finish`);
    // The rounds' new boards (normal-2056…) are checked by their kind below (scripts/gen/loop-kinds.ts).
    const spec = row.puzzle.difficulty === "normal" && row.puzzle.level >= EXTRA3_FROM ? null : specFor(row.puzzle.difficulty, row.puzzle.level);
    if (spec) {
      if (specGap(row.human, spec) !== 0) problems.push(`${row.puzzle.id}: needs ${spec.key} x${spec.minKeyMoves}, has ${row.human.key} x${row.human.keyMoves}, climaxes ${row.human.climaxes}`);
      if (row.human.trials > 0) problems.push(`${row.puzzle.id}: needs a trial placement`);
      if (row.human.fun < HUMAN_FUN_MIN) problems.push(`${row.puzzle.id}: fun ${row.human.fun} below ${HUMAN_FUN_MIN}`);
    }
    if (!regionsAreConnected(row.puzzle.size, row.puzzle.regions)) {
      problems.push(`${row.puzzle.id}: a region is not 4-connected`);
    }
  }
  console.log(`${names[difficulty]} difficulty ${Math.min(...rows.map((row) => row.scores.difficulty))}-${Math.max(...rows.map((row) => row.scores.difficulty))}`);
}

// Players meet the puzzles in ladder order (src/data/ladder.json), so that is the order that
// must climb: no big difficulty drop from one level to the next, and rising band medians.
const byId = new Map(packs.flat().map((row) => [row.puzzle.id, row]));
const ladder = LADDER.map((entry) => {
  const row = byId.get(entry.id);
  if (!row) throw new Error(`ladder.json names ${entry.id}, which is in no pack`);
  return { ...row, scores: { ...row.scores, substance: row.scores.difficulty }, key: canonicalKey(row.puzzle) };
});
// 番外 (extra) comes after 上級 on purpose at 中級's level, so it climbs on its own: the main
// ladder and the extra chapter are each checked for drops and rising bands.
const chapterOf = new Map(LADDER.map((entry) => [entry.id, entry.chapter]));
const main = ladder.filter((row) => chapterOf.get(row.puzzle.id) !== "extra");
const extra = ladder.filter((row) => chapterOf.get(row.puzzle.id) === "extra");
if (extra.some((row) => !isExtra(row.puzzle))) problems.push("ladder: a board outside normal-201… is in 番外");
for (const problem of orderProblems(main)) problems.push(`ladder ${problem}`);
console.log(`ladder bands ${substanceBands(main.map((row) => row.scores.difficulty)).join(",")}`);
if (extra.length > 0) {
  // 番外 goes round in 20-level rounds (src/game/loops.ts), section by section. A section whose new
  // boards are not made yet keeps its boards in level order, where each batch of 100
  // (scripts/gen/build-extra.ts apply) climbs by itself.
  const plainRows: typeof extra = [];
  let at = 0;
  for (const section of SECTIONS) {
    const rows = extra.slice(at, at + sectionLength(section));
    at += sectionLength(section);
    if (!sectionIds(EXTRA_ENTRIES, section)) plainRows.push(...rows);
  }
  const batches = new Map<number, typeof extra>();
  for (const row of plainRows) {
    // Batches of 100 from EXTRA_FROM, the last one before EXTRA2_FROM was 55; then 100s again.
    const level = row.puzzle.level;
    const batch = level >= EXTRA2_FROM ? 100 + Math.floor((level - EXTRA2_FROM) / 100) : Math.floor((level - EXTRA_FROM) / 100);
    batches.set(batch, [...(batches.get(batch) ?? []), row]);
  }
  for (const [batch, rows] of batches) for (const problem of orderProblems(rows)) problems.push(`番外 batch ${batch + 1} ${problem}`);
  // The chapter is meant to feel like the start of 中級: 2色の数え上げ at least twice, with a climax.
  for (const row of extra) {
    const entry = extraEntry(row.puzzle.id);
    if (!entry || entry.difficulty !== row.human.difficulty || entry.fun !== row.human.fun) problems.push(`${row.puzzle.id}: extra-index.json says ${entry?.difficulty}/${entry?.fun}, the board scores ${row.human.difficulty}/${row.human.fun}`);
    if (entry && entry.hash !== row.puzzle.id && entry.hash !== shortHash(canonicalKey(row.puzzle))) problems.push(`${row.puzzle.id}: extra-index.json hash is not this board's`);
    if (row.puzzle.level < EXTRA3_FROM && specGap(row.human, EXTRA_SPEC) !== 0) problems.push(`${row.puzzle.id}: 番外 needs count-2 x2 and a climax, has ${row.human.key} x${row.human.keyMoves}, climaxes ${row.human.climaxes}`);
  }
  // In the rounds every slot holds its kind of board, an "old" slot one of its section's earlier
  // 番外 boards, and the 大物 that close the rounds never get lighter from one round to the next
  // inside a section.
  let lastBoss = 0;
  extra.forEach((row, index) => {
    const step = EXTRA_FIRST_STEP + index;
    const place = roundOf(step);
    const section = SECTIONS.find((one) => step >= one.firstStep && step < one.firstStep + sectionLength(one));
    if (!place || !section) return problems.push(`${row.puzzle.id}: step ${step} is in no round`);
    if (plainRows.includes(row)) return;
    // Each section climbs on its own (the 大物 of レベル1001〜 were made first, 2026-12-19).
    if (step === section.firstStep) lastBoss = 0;
    const where = `round ${place.round} slot ${place.position}`;
    if (place.slot === "old") {
      if (row.puzzle.level < section.old[0] || row.puzzle.level >= section.old[1]) problems.push(`${row.puzzle.id}: ${where} wants a board from normal-${section.old[0]}…${section.old[1] - 1}`);
      return;
    }
    if (!judge(place.slot, row.puzzle)) problems.push(`${row.puzzle.id}: ${where} is not a ${place.slot} board`);
    if (place.slot === "boss") {
      if (row.human.search < lastBoss) problems.push(`${row.puzzle.id}: round ${place.round}'s 大物 is lighter than the one before`);
      lastBoss = row.human.search;
    }
  });
  console.log(`番外 bands ${substanceBands(extra.map((row) => row.scores.difficulty)).join(",")}`);
}

// Quotas count the three 50-level packs; 番外 boards have their own spec above.
const tallies = new Map<string, number>();
for (const row of packs.flat().filter((item) => !isExtra(item.puzzle))) {
  const key = `${row.puzzle.difficulty}:${row.puzzle.size}:${row.puzzle.givens.length}:${row.scores.tier}`;
  tallies.set(key, (tallies.get(key) ?? 0) + 1);
}
for (const quota of QUOTAS) {
  const key = `${quota.difficulty}:${quota.size}:${quota.givens}:${quota.tier}`;
  const count = tallies.get(key) ?? 0;
  if (count !== quota.count) problems.push(`${key} has ${count}, quota ${quota.count}`);
}

mkdirSync(docs, { recursive: true });
for (const rows of packs) {
  const difficulty = rows[0]!.puzzle.difficulty;
  const png = await chart(rows, names[difficulty]);
  const path = resolve(docs, `scores-${difficulty}.png`);
  writeFileSync(path, png);
  console.log(`wrote ${path}`);
}

if (problems.length > 0) {
  console.error(problems.slice(0, 20).join("\n"));
  console.error(`${problems.length} problems`);
  process.exit(1);
}
console.log("evaluation checks passed");

async function chart(rows: Row[], title: string): Promise<Buffer> {
  const width = 1000;
  const height = 460;
  const left = 54;
  const right = 24;
  const top = 46;
  const bottom = 78;
  const plotW = width - left - right;
  const plotH = height - top - bottom;
  const maxLevel = Math.max(1, rows.length - 1);
  const xOf = (index: number) => left + (index / maxLevel) * plotW;
  const yOf = (value: number) => top + (1 - value / 100) * plotH;
  const line = (key: keyof Scores, color: string) => {
    const points = rows.map((row, index) => `${xOf(index).toFixed(1)},${yOf(row.scores[key] as number).toFixed(1)}`).join(" ");
    return `<polyline fill="none" stroke="${color}" stroke-width="1.6" points="${points}"/>`;
  };
  const grid = [0, 25, 50, 75, 100]
    .map((value) => {
      const y = yOf(value);
      return `<line x1="${left}" y1="${y}" x2="${width - right}" y2="${y}" stroke="#f0e2dc"/><text x="${left - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="#7a635c">${value}</text>`;
    })
    .join("");
  const ticks = [1, Math.round(rows.length / 2), rows.length]
    .map((level) => {
      const x = xOf(level - 1);
      return `<text x="${x}" y="${top + plotH + 18}" text-anchor="middle" font-size="11" fill="#7a635c">${level}</text>`;
    })
    .join("");
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" fill="#fffaf8"/>
  <text x="${left}" y="28" font-size="18" font-family="sans-serif" font-weight="700" fill="#3a2a26">${title}のレベル順</text>
  ${grid}
  ${line("difficulty", "#c45c4a")}
  ${line("fun", "#2f7d4a")}
  ${line("substance", "#3d5a80")}
  <line x1="${left}" y1="${top + plotH}" x2="${width - right}" y2="${top + plotH}" stroke="#d9c7c0"/>
  ${ticks}
  <text x="${(left + width - right) / 2}" y="${top + plotH + 36}" text-anchor="middle" font-size="12" fill="#7a635c">レベル</text>
  <g font-family="sans-serif" font-size="12" fill="#3a2a26">
    <rect x="${left}" y="${height - 28}" width="12" height="12" fill="#c45c4a"/><text x="${left + 18}" y="${height - 17}">難しさ</text>
    <rect x="${left + 90}" y="${height - 28}" width="12" height="12" fill="#2f7d4a"/><text x="${left + 108}" y="${height - 17}">楽しさ</text>
    <rect x="${left + 180}" y="${height - 28}" width="12" height="12" fill="#3d5a80"/><text x="${left + 198}" y="${height - 17}">解きごたえ</text>
  </g>
</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
