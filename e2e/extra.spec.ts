import { readFileSync } from "node:fs";
import type { Puzzle } from "../src/game/types.ts";
import { expect, test } from "./fixture.ts";
import { LADDER, openPuzzle, placeSolution, stepOf } from "./helpers.ts";
import { skipIntros } from "./seen.ts";

// 番外 boards come from their own chunk (catalog.ts loadPuzzle): one opens, plays and clears.
const extra = ["extra", "extra-2", "extra-3"].flatMap((name) => JSON.parse(readFileSync(new URL(`../src/data/puzzles-${name}.json`, import.meta.url), "utf8")) as Puzzle[]);
const first = extra[0]!;
/** The last level: the 大物 that closes the 50th round (loops.ts). */
const last = extra.find((puzzle) => puzzle.id === LADDER.at(-1))!;

test("番外の盤が開いて、解ける", async ({ page }) => {
  await skipIntros(page);
  await openPuzzle(page, first);
  await expect(page.getByTestId("difficulty-label")).toHaveText("第5章");
  await placeSolution(page, first);
  await expect(page.getByTestId("clear-title")).toBeVisible();
});

test("はしごの最後の番外の盤も開く", async ({ page }) => {
  expect(stepOf(last.id)).toBe(2000);
  await skipIntros(page);
  await openPuzzle(page, last);
});

test("レベル1001からは20問ずつの巡に分かれ、20問目に大物の印がつく", async ({ page }) => {
  await skipIntros(page);
  await page.goto("/#/levels/extra");
  await expect(page.getByTestId("round-1")).toHaveText(/第1巡/);
  await expect(page.getByTestId("round-50")).toHaveText(/第50巡/);
  const boss = LADDER[1999]!;
  await expect(page.getByTestId(`level-${boss}`).getByTestId("level-boss-mark")).toBeAttached();
});
