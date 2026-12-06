import { readFileSync } from "node:fs";
import type { Puzzle } from "../src/game/types.ts";
import { expect, test } from "./fixture.ts";
import { finishCelebration, openPuzzle, placeSolution, touchTap } from "./helpers.ts";
import { artifactShot } from "./shots.ts";

const puzzles = JSON.parse(readFileSync(new URL("../src/data/puzzles-normal.json", import.meta.url), "utf8")) as Puzzle[];
const byId = (id: string) => puzzles.find((item) => item.id === id)!;
const firstFree = (puzzle: Puzzle) => {
  for (let row = 0; row < puzzle.size; row += 1) {
    const cell = row * puzzle.size + puzzle.solution[row]!;
    if (!puzzle.givens.includes(cell)) return { row, col: puzzle.solution[row]! };
  }
  throw new Error("no free row");
};

test("色ふさぎが要る所で正しくネコを置くと、ひらめき！が出て消える", async ({ page }) => {
  const puzzle = byId("normal-6");
  await openPuzzle(page, puzzle);
  const { row, col } = firstFree(puzzle);
  await touchTap(page, `cell-${row}-${col}`, 2);
  const aha = page.getByTestId(`cell-${row}-${col}`).getByTestId("aha");
  await expect(aha).toBeVisible();
  await expect(aha).toContainText("色ふさぎ");
  await page.screenshot({ path: artifactShot("aha.png") });
  await expect(aha).toHaveCount(0, { timeout: 4000 });
});

test("単独で進める所では、ひらめき！は出ない", async ({ page }) => {
  const puzzle = byId("normal-1");
  await openPuzzle(page, puzzle);
  const { row, col } = firstFree(puzzle);
  await touchTap(page, `cell-${row}-${col}`, 2);
  await expect(page.getByTestId(`cell-${row}-${col}`)).toHaveAttribute("data-state", "cat");
  await page.waitForTimeout(300);
  await expect(page.getByTestId("aha")).toHaveCount(0);
});

test("クリアの札に、その回のひらめきの数が出る", async ({ page }) => {
  const puzzle = byId("normal-6");
  await openPuzzle(page, puzzle);
  await placeSolution(page, puzzle);
  await finishCelebration(page);
  await expect(page.getByTestId("clear-aha")).toHaveText(/ひらめき \d+回/);
});

test("ヒントを見たあとのネコには、ひらめき！は出ない", async ({ page }) => {
  const puzzle = byId("normal-6");
  await openPuzzle(page, puzzle);
  await page.getByTestId("hint").click();
  const { row, col } = firstFree(puzzle);
  await touchTap(page, `cell-${row}-${col}`, 2);
  await expect(page.getByTestId(`cell-${row}-${col}`)).toHaveAttribute("data-state", "cat");
  await page.waitForTimeout(300);
  await expect(page.getByTestId("aha")).toHaveCount(0);
});
