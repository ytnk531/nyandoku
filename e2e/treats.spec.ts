import { readFileSync } from "node:fs";
import type { Puzzle } from "../src/game/types.ts";
import { expect, test } from "./fixture.ts";
import { finishCelebration, placeSolution, storedPoints, touchTap } from "./helpers.ts";

const puzzles = JSON.parse(readFileSync(new URL("../src/data/puzzles-normal.json", import.meta.url), "utf8")) as Puzzle[];
const puzzle = puzzles.find((item) => item.id === "normal-1");
if (!puzzle) throw new Error("normal-1 is missing");

/** A cell off the solution that is not fixed. */
function wrongCell(board: Puzzle): string {
  for (let index = 0; index < board.regions.length; index += 1) {
    if (board.givens.includes(index)) continue;
    const row = Math.floor(index / board.size);
    const col = index % board.size;
    if (board.solution[row] !== col) return `cell-${row}-${col}`;
  }
  throw new Error("no wrong cell");
}

test("初めてクリアすると、残ったねこ缶のぶんのポイントが付き、クリアの画面に内訳が出る", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("nyandoku-rules-seen", "1"));
  await page.goto("/#/play/normal-1");
  await expect(page.getByTestId("board")).toBeVisible();
  await touchTap(page, wrongCell(puzzle), 2);
  await expect(page.getByTestId("lives")).toHaveAttribute("data-lives", "2");
  await placeSolution(page, puzzle);
  await finishCelebration(page);
  // 2 cans left, 2 points each (src/game/points.ts TREAT_POINTS).
  await expect(page.getByTestId("treat-points")).toHaveText("残ったねこ缶2つをねこに +4");
  const shown = Number((await page.getByTestId("awarded-points").textContent())?.replace("+", ""));
  expect(await storedPoints(page)).toBe(shown);
});
