import { readFileSync } from "node:fs";
import type { Puzzle } from "../src/game/types.ts";
import { expect, test } from "./fixture.ts";
import { expectClearedAndNext, LADDER, openPuzzle, placeSolution } from "./helpers.ts";

type Band = { difficulty: Puzzle["difficulty"]; size: number; tier: string; levels: string };

const PUZZLES = [
  ...JSON.parse(readFileSync(new URL("../src/data/puzzles-normal.json", import.meta.url), "utf8")),
  ...JSON.parse(readFileSync(new URL("../src/data/puzzles-hard.json", import.meta.url), "utf8")),
  ...JSON.parse(readFileSync(new URL("../src/data/puzzles-ultra.json", import.meta.url), "utf8")),
] as Puzzle[];

const PROFILE = JSON.parse(readFileSync(new URL("../src/data/difficulty-profile.json", import.meta.url), "utf8")) as {
  bands: Band[];
};

const TOTAL: Record<Puzzle["difficulty"], number> = {
  normal: PUZZLES.filter((puzzle) => puzzle.difficulty === "normal").length,
  hard: PUZZLES.filter((puzzle) => puzzle.difficulty === "hard").length,
  ultra: PUZZLES.filter((puzzle) => puzzle.difficulty === "ultra").length,
};

// Only puzzles on the ladder: the ones taken off (ladder-order.ts OFF_LADDER) have no level number.
const selected = (process.env.NYANDOKU_E2E_ALL === "1" ? PUZZLES : sample(PROFILE.bands)).filter((puzzle) => LADDER.includes(puzzle.id));

for (const puzzle of selected) {
  test(`答えを置いてクリアし、次の問題を開く ${puzzle.id}`, async ({ page }) => {
    test.setTimeout(90_000);
    await openPuzzle(page, puzzle);
    await expect(page.getByTestId("progress")).toContainText(`/${puzzle.size}`);
    await placeAndAdvance(page, puzzle);
  });
}

function sample(bands: Band[]): Puzzle[] {
  const chosen: Puzzle[] = [];
  const seen = new Set<string>();
  for (const band of bands) {
    const levels = expand(band.levels).filter((level) => level < TOTAL[band.difficulty]);
    const picks = [...new Set([levels[0], levels[levels.length - 1]].filter((level) => level !== undefined))];
    for (const level of picks) {
      const puzzle = PUZZLES.find((item) => item.difficulty === band.difficulty && item.level === level);
      if (!puzzle || seen.has(puzzle.id)) continue;
      seen.add(puzzle.id);
      chosen.push(puzzle);
    }
  }
  return chosen;
}

function expand(levels: string): number[] {
  const values: number[] = [];
  for (const part of levels.split(",")) {
    const [start, end] = part.split("-").map(Number);
    if (end === undefined) values.push(start!);
    else for (let level = start!; level <= end; level += 1) values.push(level);
  }
  return values;
}

async function placeAndAdvance(page: Parameters<typeof openPuzzle>[0], puzzle: Puzzle) {
  await placeSolution(page, puzzle);
  await expectClearedAndNext(page, puzzle);
}
