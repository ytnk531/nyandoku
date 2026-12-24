import { appendFileSync, existsSync, readdirSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

/**
 * Size budget for the built app (dist/, from `npm run build`). Players open nyandoku on phones,
 * often on mobile data, and the first screen waits for the entry chunk. The bundle grew by about
 * 20% in one evening without anyone noticing, so CI now prints the sizes and fails past these
 * limits. Raising a limit is fine when the growth is worth it: change it here in the same commit
 * and say why in the message.
 */
const BUDGET_KB = {
  /**
   * The entry chunk index.html loads first, gzipped. 175 → 177 (2026-12-20): the 番外 rounds
   * (loops.ts) list 930 new boards in extra-index.json, which the level list reads at start.
   * 177 → 178 (2026-12-20): ねこ缶 (points for the treats left, the rule text and its release note).
   */
  entry: 178,
  /** All CSS, gzipped. */
  css: 12,
  /** Any chunk loaded later (puzzle packs, old catalogs, demos), gzipped. */
  lazy: 80,
  /** All of ねこの裏口 (ura.html, 30 games and 900 boards), gzipped. Only its visitors load it. */
  ura: 80,
};

const dist = process.argv[2] ?? "dist";
if (!existsSync(`${dist}/index.html`)) {
  console.error(`${dist}/index.html がありません。先に npm run build を回してください。`);
  process.exit(1);
}
const html = readFileSync(`${dist}/index.html`, "utf8");
const entryName = /<script[^>]+src="\/?assets\/([^"]+\.js)"/.exec(html)?.[1];
if (!entryName) throw new Error("index.html に入口のスクリプトが見つかりません");

type Row = { file: string; kind: "entry" | "css" | "lazy"; raw: number; gzip: number };
const rows: Row[] = readdirSync(`${dist}/assets`)
  .filter((file) => file.endsWith(".js") || file.endsWith(".css"))
  .map((file) => {
    const bytes = readFileSync(`${dist}/assets/${file}`);
    const kind: Row["kind"] = file === entryName ? "entry" : file.endsWith(".css") ? "css" : "lazy";
    return { file, kind, raw: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length };
  })
  .sort((a, b) => b.gzip - a.gzip);

const uraFiles = existsSync(`${dist}/assets/ura`) ? readdirSync(`${dist}/assets/ura`) : [];
const ura = uraFiles.reduce((sum, file) => sum + gzipSync(readFileSync(`${dist}/assets/ura/${file}`), { level: 9 }).length, 0);

const kb = (bytes: number) => (bytes / 1024).toFixed(1);
const over: string[] = [];
const css = rows.filter((row) => row.kind === "css").reduce((sum, row) => sum + row.gzip, 0);
if (css > BUDGET_KB.css * 1024) over.push(`CSS の合計 ${kb(css)} kB > ${BUDGET_KB.css} kB`);
if (ura > BUDGET_KB.ura * 1024) over.push(`ねこの裏口の合計 ${kb(ura)} kB > ${BUDGET_KB.ura} kB`);
for (const row of rows) {
  if (row.kind === "entry" && row.gzip > BUDGET_KB.entry * 1024) over.push(`入口 ${row.file} ${kb(row.gzip)} kB > ${BUDGET_KB.entry} kB`);
  if (row.kind === "lazy" && row.gzip > BUDGET_KB.lazy * 1024) over.push(`${row.file} ${kb(row.gzip)} kB > ${BUDGET_KB.lazy} kB`);
}

const table = [
  "| ファイル | 種類 | gzip | 元 |",
  "| --- | --- | ---: | ---: |",
  ...rows.map((row) => `| ${row.file} | ${row.kind} | ${kb(row.gzip)} kB | ${kb(row.raw)} kB |`),
].join("\n");
const summary = `### バンドルの大きさ\n\n入口 ${kb(rows.find((row) => row.kind === "entry")!.gzip)} kB / ${BUDGET_KB.entry} kB（gzip）、ねこの裏口 ${kb(ura)} kB / ${BUDGET_KB.ura} kB\n\n${table}\n`;
console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);

if (over.length > 0) {
  for (const line of over) console.error(`::error title=size budget::${line}`);
  console.error("上限を超えました。大きくなった理由を確かめ、分けて遅く読む（import()）か、意図した増加なら scripts/size-budget.ts の上限を上げてください。");
  process.exit(1);
}
