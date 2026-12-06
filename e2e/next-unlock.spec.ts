import { readFileSync } from "node:fs";
import type { Puzzle } from "../src/game/types.ts";
import { expect, test } from "./fixture.ts";
import { finishCelebration, placeSolution } from "./helpers.ts";
import { skipIntros } from "./seen.ts";

const puzzle = (JSON.parse(readFileSync(new URL("../src/data/puzzles-normal.json", import.meta.url), "utf8")) as Puzzle[]).find((p) => p.id === "normal-1")!;

test("クリアすると、次の10レベルが開くまでの残りが出る", async ({ page }) => {
  await skipIntros(page);
  await page.goto("/#/play/normal-1");
  await expect(page.getByTestId("board")).toBeVisible();
  await placeSolution(page, puzzle);
  await finishCelebration(page);
  await expect(page.getByTestId("next-unlock")).toHaveText("あと9面クリアで、次の10レベルが開きます。");
});
