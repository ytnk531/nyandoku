/**
 * Line player ratings up next to the difficulty measures.
 * The summary is empty until forms can be read. See docs/generator-tournament.md.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { CATALOG, loadPack } from "../../src/game/catalog.ts";
import { measurePuzzle, regionShape } from "../../src/game/opening.ts";

const file = resolve(import.meta.dirname, "../../src/data/feedback-summary.json");
const summary = JSON.parse(readFileSync(file, "utf8")) as Record<string, { good?: number; ok?: number; bad?: number }>;
const ids = Object.keys(summary);
if (ids.length === 0) {
  console.log("評価はまだ集まっていません。feedback-summary.json が空です。");
  process.exit(0);
}

for (const difficulty of ["normal", "hard", "ultra"] as const) await loadPack(difficulty);

for (const id of ids) {
  const meta = CATALOG.find((item) => item.hash === id || item.id === id);
  const rating = summary[id]!;
  if (!meta) {
    console.log(`${id} は今のカタログにありません good=${rating.good ?? 0} bad=${rating.bad ?? 0}`);
    continue;
  }
  const pack = await loadPack(meta.difficulty);
  const puzzle = pack.find((item) => item.id === meta.id);
  if (!puzzle) continue;
  const opening = measurePuzzle(puzzle);
  const shape = regionShape(puzzle.size, puzzle.regions);
  console.log(
    `${meta.id} good=${rating.good ?? 0} ok=${rating.ok ?? 0} bad=${rating.bad ?? 0} tier=${opening.tier} instant=${opening.instantCats} logic=${opening.logicCats} tiny=${shape.tiny} straight=${shape.shortStraight} human=${opening.human}`,
  );
}
