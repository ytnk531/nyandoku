import { expect, test, type Page } from "@playwright/test";
import { PUZZLES } from "../src/data/puzzles.ts";

const puzzle = PUZZLES.find((item) => item.id === "normal-1");
if (!puzzle) throw new Error("normal-1 is missing");

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
});

test("start, play, and win on a phone", async ({ page }) => {
  await expect(page.getByTestId("start-screen")).toBeVisible();
  await expect(page.getByRole("heading", { name: "にゃんどく" })).toBeVisible();
  await page.screenshot({ path: "docs/screenshots/start.png" });

  await page.getByTestId("play-normal").click();
  await expect(page.getByTestId("board")).toBeVisible();
  await expect(page.getByRole("heading", { name: "レベル 1" })).toBeVisible();

  const solution = new Set(puzzle.solution.map((col, row) => `${row}-${col}`));
  const given = new Set(puzzle.givens);
  let marked = 0;
  await page.getByTestId("mode-mark").click();
  for (let row = 0; row < puzzle.size && marked < 3; row += 1) {
    for (let col = 0; col < puzzle.size && marked < 3; col += 1) {
      const key = `${row}-${col}`;
      const index = row * puzzle.size + col;
      if (solution.has(key) || given.has(index)) continue;
      await page.getByTestId(`cell-${row}-${col}`).click();
      marked += 1;
    }
  }

  await page.getByTestId("mode-cat").click();
  const first = firstSolutionCell(puzzle.solution, puzzle.givens, puzzle.size);
  await page.getByTestId(`cell-${first.row}-${first.col}`).click();
  await expect(page.getByTestId(`cell-${first.row}-${first.col}`)).toHaveAttribute("data-state", "cat");
  await page.screenshot({ path: "docs/screenshots/mid-game.png" });

  await page.getByTestId("check").click();
  await expect(page.getByRole("heading", { name: "チェック" })).toBeVisible();
  await page.getByRole("button", { name: "わかった" }).click();

  for (let row = 0; row < puzzle.size; row += 1) {
    const col = puzzle.solution[row]!;
    const index = row * puzzle.size + col;
    if (puzzle.givens.includes(index)) continue;
    if (row === first.row && col === first.col) continue;
    await page.getByTestId(`cell-${row}-${col}`).click();
  }

  await expect(page.getByTestId("win-screen")).toBeVisible();
  await expect(page.getByRole("heading", { name: "クリア" })).toBeVisible();
  await page.screenshot({ path: "docs/screenshots/win.png" });
});

test("undo, hint, timer, and saved progress", async ({ page }) => {
  await page.getByTestId("play-normal").click();
  await page.getByTestId("mode-mark").click();
  await page.getByTestId("cell-0-0").click();
  const before = await page.getByTestId("cell-0-0").getAttribute("data-state");
  if (before === "given") {
    await page.getByTestId("cell-0-1").click();
  }
  await page.getByTestId("undo").click();
  await expect(page.getByTestId("timer")).not.toHaveText("0:00", { timeout: 4000 });
  await page.getByTestId("hint").click();
  await expect(page.locator("[data-hint='true']")).toHaveCount(1);

  await page.reload();
  await expect(page.getByTestId("continue")).toBeVisible();
  await page.getByTestId("continue").click();
  await expect(page.getByTestId("board")).toBeVisible();
});

test("no horizontal scroll at 360px", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 360, height: 740 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await page.goto("/");
  await expectNoHorizontalScroll(page);
  await page.getByTestId("play-ultra").click();
  await expect(page.getByTestId("board")).toBeVisible();
  await expectNoHorizontalScroll(page);
  await page.getByTestId("hint").click();
  await expectNoHorizontalScroll(page);
  await context.close();
});

function firstSolutionCell(solution: number[], givens: number[], size: number): { row: number; col: number } {
  for (let row = 0; row < solution.length; row += 1) {
    const col = solution[row]!;
    if (!givens.includes(row * size + col)) return { row, col };
  }
  return { row: 0, col: solution[0]! };
}

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}
