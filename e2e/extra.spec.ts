import { readFileSync } from "node:fs";
import type { Puzzle } from "../src/game/types.ts";
import { expect, test } from "./fixture.ts";
import { openPuzzle, placeSolution, stepOf } from "./helpers.ts";
import { skipIntros } from "./seen.ts";

// 番外 boards come from their own chunk (catalog.ts loadPuzzle): one opens, plays and clears.
const extra = ["extra", "extra-2"].flatMap((name) => JSON.parse(readFileSync(new URL(`../src/data/puzzles-${name}.json`, import.meta.url), "utf8")) as Puzzle[]);
const first = extra[0]!;
const last = extra.at(-1)!;

test("番外の盤が開いて、解ける", async ({ page }) => {
  await skipIntros(page);
  await openPuzzle(page, first);
  await expect(page.getByTestId("difficulty-label")).toHaveText("第5章");
  await placeSolution(page, first);
  await expect(page.getByTestId("clear-title")).toBeVisible();
});

test("はしごの最後の番外の盤も開く", async ({ page }) => {
  expect(stepOf(last.id)).toBe(145 + extra.length);
  await skipIntros(page);
  await openPuzzle(page, last);
});
