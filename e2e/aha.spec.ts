import { readFileSync } from "node:fs";
import { markAhaFor } from "../src/game/aha.ts";
import type { CellUser, Puzzle } from "../src/game/types.ts";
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
  await expect(aha).toHaveText("ひらめき！");
  await page.screenshot({ path: artifactShot("aha.png") });
  await expect(aha).toHaveCount(0, { timeout: 4000 });
});

test("色ふさぎで決まる×を付けると、その×に ひらめき！ が出る", async ({ page }) => {
  const puzzle = byId("normal-6");
  const start: CellUser[] = Array.from({ length: puzzle.size * puzzle.size }, () => "empty");
  for (const given of puzzle.givens) start[given] = "cat";
  const cell = [...start.keys()].find((index) => markAhaFor(puzzle, start, [index]) !== null)!;
  const testId = `cell-${Math.floor(cell / puzzle.size)}-${cell % puzzle.size}`;
  await openPuzzle(page, puzzle);
  await touchTap(page, testId, 1);
  const aha = page.getByTestId(testId).getByTestId("aha");
  await expect(aha).toBeVisible();
  await expect(page.getByTestId(testId)).toHaveAttribute("data-state", "mark");
  await page.screenshot({ path: artifactShot("aha-mark.png") });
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
