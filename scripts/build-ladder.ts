/**
 * Writes src/data/ladder.json: the three packs as one ladder of levels in chapters (see
 * src/game/ladder-order.ts). Puzzle ids stay as they are, so clears, boards and ratings keep
 * pointing at the same puzzles. Run after any pack rebuild: `npx tsx scripts/build-ladder.ts`.
 * tests/ladder.test.ts fails while ladder.json is out of date.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CHAPTERS } from "../src/game/chapters.ts";
import { orderLadder } from "../src/game/ladder-order.ts";
import type { Puzzle } from "../src/game/types.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const puzzles = (["normal", "hard", "ultra", "extra", "extra-2"] as const).flatMap((pack) => JSON.parse(readFileSync(resolve(root, `src/data/puzzles-${pack}.json`), "utf8")) as Puzzle[]);
const rows = orderLadder(puzzles);
// 番外 is not written here: catalog.ts appends it from extra-index.json in level order, which is
// where orderLadder puts it too (tests/ladder.test.ts checks the two agree).
const written = rows.filter((row) => row.chapter !== "extra");
writeFileSync(resolve(root, "src/data/ladder.json"), `[\n${written.map((row) => JSON.stringify({ id: row.id, chapter: row.chapter })).join(",\n")}\n]\n`);
for (const chapter of CHAPTERS) {
  const inChapter = rows.filter((row) => row.chapter === chapter);
  console.log(chapter, inChapter.length, inChapter.map((row) => `${row.id}:${row.search.toFixed(0)}`).join(" "));
}
