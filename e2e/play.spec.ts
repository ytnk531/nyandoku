import { expect, test, type Page } from "@playwright/test";
import { PUZZLES } from "../src/data/puzzles.ts";

const puzzle = PUZZLES.find((item) => item.id === "normal-1");
if (!puzzle) throw new Error("normal-1 is missing");

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("nyandoku-rules-seen", "1"));
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
});

test("start, play, and win on a phone", async ({ page }) => {
  await expect(page.getByTestId("play-screen")).toBeVisible();
  await expect(page.getByRole("heading", { name: "レベル 1" })).toBeVisible();
  await expect(page.getByText("難易度")).toBeVisible();
  await expect(page.getByTestId("status")).toContainText("固定されたネコから始めましょう。");
  await page.screenshot({ path: "docs/screenshots/start.png" });

  const solution = new Set(puzzle.solution.map((col, row) => `${row}-${col}`));
  const given = new Set(puzzle.givens);
  let marked = 0;
  for (let row = 0; row < puzzle.size && marked < 3; row += 1) {
    for (let col = 0; col < puzzle.size && marked < 3; col += 1) {
      const index = row * puzzle.size + col;
      if (solution.has(`${row}-${col}`) || given.has(index)) continue;
      await page.getByTestId(`cell-${row}-${col}`).click();
      await expect(page.getByTestId(`cell-${row}-${col}`)).toHaveAttribute("data-state", "mark");
      marked += 1;
    }
  }

  const first = firstSolutionCell(puzzle.solution, puzzle.givens, puzzle.size);
  const firstCell = page.getByTestId(`cell-${first.row}-${first.col}`);
  await firstCell.click();
  await firstCell.click();
  await expect(firstCell).toHaveAttribute("data-state", "cat");
  await page.screenshot({ path: "docs/screenshots/mid-game.png" });

  for (let row = 0; row < puzzle.size; row += 1) {
    const col = puzzle.solution[row]!;
    const index = row * puzzle.size + col;
    if (puzzle.givens.includes(index)) continue;
    if (row === first.row && col === first.col) continue;
    const cell = page.getByTestId(`cell-${row}-${col}`);
    await cell.click();
    await cell.click();
  }

  await expect(page.getByTestId("win-screen")).toBeVisible();
  await expect(page.getByRole("heading", { name: "クリア！" })).toBeVisible();
  await expect(page.getByTestId("clear-time")).toContainText("クリアタイム");
  await page.screenshot({ path: "docs/screenshots/win.png" });
});

test("undo, hint, and saved progress", async ({ page }) => {
  const cell = page.getByTestId("cell-0-0");
  const state = await cell.getAttribute("data-state");
  const target = state === "given" ? page.getByTestId("cell-0-1") : cell;
  await target.click();
  await expect(target).toHaveAttribute("data-state", "mark");
  await page.getByTestId("undo").click();
  await expect(page.getByTestId("status")).toContainText("直前の手を戻しました。");
  await target.click();
  await page.getByTestId("hint").click();
  await expect(page.locator("[data-hint='true']")).toHaveCount(1);

  await page.reload();
  await expect(page.getByTestId("board")).toBeVisible();
  await expect(target).toHaveAttribute("data-state", "mark");
});

test("no horizontal scroll at 360px", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 360, height: 740 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await page.addInitScript(() => localStorage.setItem("nyandoku-rules-seen", "1"));
  await page.goto("/");
  await expectNoHorizontalScroll(page);
  await page.getByTestId("mode-ultra").click();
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
