import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import type { Puzzle } from "../src/game/types.ts";

const PUZZLES = JSON.parse(readFileSync(new URL("../src/data/puzzles.json", import.meta.url), "utf8")) as Puzzle[];

const normal = required("normal-1");
const hard = required("hard-1");
const ultra = required("ultra-1");

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("nyandoku-rules-seen", "1"));
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
});

test("clears one puzzle of each difficulty", async ({ page }) => {
  test.setTimeout(120_000);
  await expect(page.getByTestId("play-screen")).toBeVisible();
  await expect(page.getByRole("heading", { name: "レベル 1" })).toBeVisible();
  await expect(page.getByText("難易度")).toBeVisible();
  await expect(page.getByTestId("progress")).toContainText("/6");
  await expect(page.getByTestId("status")).toContainText("固定されたネコから始めましょう。");
  await page.screenshot({ path: "docs/screenshots/start.png" });

  await solve(page, normal, "docs/screenshots/normal-mid.png", "docs/screenshots/normal-clear.png");
  await expect(page.getByTestId("unlocked-note")).toContainText("新たに5個のレベルが解放されました。");
  await page.getByTestId("next-level").click();
  await expect(page.getByRole("heading", { name: "レベル 2" })).toBeVisible();

  await page.getByTestId("mode-hard").click();
  await expect(page.getByRole("heading", { name: "ハード レベル 1" })).toBeVisible();
  await expect(page.getByTestId("progress")).toContainText("/8");
  await solve(page, hard, "docs/screenshots/hard-mid.png", "docs/screenshots/hard-clear.png");

  await page.getByTestId("mode-ultra").click();
  await expect(page.getByRole("heading", { name: "超難問 レベル 1" })).toBeVisible();
  await expect(page.getByTestId("status")).toContainText("今回は固定ネコがありません。");
  await expect(page.getByTestId("progress")).toContainText("/9");
  await solve(page, ultra, "docs/screenshots/ultra-mid.png", "docs/screenshots/ultra-clear.png");
});

test("locks levels beyond the first ten", async ({ page }) => {
  await page.getByTestId("levels").click();
  await expect(page.getByTestId("unlocked-count")).toHaveText("10/50 解放済み");
  await expect(page.getByTestId("level-normal-11")).toHaveAttribute("data-locked", "true");
  await page.getByTestId("level-normal-11").click();
  await expect(page.getByTestId("lock-message")).toHaveText("レベル 11はまだロックされています。");
  await expect(page.getByRole("heading", { name: "レベル 1" })).toBeVisible();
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

test("no horizontal scroll at 360px, including an 11×11 board", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 360, height: 740 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  const cleared: Record<string, { elapsedMs: number; hintsUsed: number }> = {};
  for (let level = 1; level <= 8; level += 1) cleared[`hard-${level}`] = { elapsedMs: 1000, hintsUsed: 0 };
  await page.addInitScript((payload) => {
    localStorage.setItem("nyandoku-rules-seen", "1");
    localStorage.setItem("nyandoku-save-v2", payload);
  }, JSON.stringify({ version: 1, settings: {}, lastPuzzleId: null, games: {}, cleared }));
  await page.goto("/");
  await expectNoHorizontalScroll(page);
  await page.getByTestId("mode-ultra").click();
  await expect(page.getByTestId("board")).toBeVisible();
  await expectNoHorizontalScroll(page);
  await page.getByTestId("mode-hard").click();
  await page.getByTestId("levels").click();
  await page.getByTestId("level-hard-31").click();
  await expect(page.getByRole("heading", { name: "ハード レベル 31" })).toBeVisible();
  await expect(page.getByTestId("progress")).toContainText("/11");
  await expect(page.getByTestId("board").locator("[data-cell='true']")).toHaveCount(121);
  await expectNoHorizontalScroll(page);
  await page.getByTestId("hint").click();
  await expectNoHorizontalScroll(page);
  await context.close();
});

function required(id: string): Puzzle {
  const puzzle = PUZZLES.find((item) => item.id === id);
  if (!puzzle) throw new Error(`${id} is missing`);
  return puzzle;
}

async function solve(page: Page, puzzle: Puzzle, midPath: string, clearPath: string) {
  const first = firstSolutionCell(puzzle);
  const firstCell = page.getByTestId(`cell-${first.row}-${first.col}`);
  await firstCell.click();
  await firstCell.click();
  await expect(firstCell).toHaveAttribute("data-state", "cat");
  await page.screenshot({ path: midPath });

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
  await page.screenshot({ path: clearPath, fullPage: true });
}

function firstSolutionCell(puzzle: Puzzle): { row: number; col: number } {
  for (let row = 0; row < puzzle.solution.length; row += 1) {
    const col = puzzle.solution[row]!;
    if (!puzzle.givens.includes(row * puzzle.size + col)) return { row, col };
  }
  return { row: 0, col: puzzle.solution[0]! };
}

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}
