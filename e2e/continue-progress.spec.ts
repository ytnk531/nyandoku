import { readFileSync } from "node:fs";
import type { Puzzle } from "../src/game/types.ts";
import { expect, test } from "./fixture.ts";
import { touchTap } from "./helpers.ts";
import { skipIntros } from "./seen.ts";

const puzzle = (JSON.parse(readFileSync(new URL("../src/data/puzzles-normal.json", import.meta.url), "utf8")) as Puzzle[]).find((p) => p.id === "normal-1")!;

test("途中の盤があると、ホームのつづきからに置いたねこの数が出る", async ({ page }) => {
  await skipIntros(page);
  await page.goto("/#/play/normal-1");
  await expect(page.getByTestId("board")).toBeVisible();
  const free = Array.from({ length: puzzle.size }, (_, row) => row).filter((row) => !puzzle.givens.includes(row * puzzle.size + puzzle.solution[row]!));
  for (const row of free.slice(0, 2)) {
    const id = `cell-${row}-${puzzle.solution[row]}`;
    await touchTap(page, id, 2);
    await expect(page.getByTestId(id)).toHaveAttribute("data-state", "cat");
  }
  await page.goto("/#/");
  await expect(page.getByTestId("continue")).toContainText("つづきから");
  await expect(page.getByTestId("continue-level")).toHaveText(`レベル 1・ねこ 2/${free.length}匹まで`);
});
