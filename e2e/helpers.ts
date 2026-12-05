import { expect, type Page } from "@playwright/test";
import type { Difficulty, Puzzle } from "../src/game/types.ts";

const TITLES: Record<Difficulty, (level: number) => string> = {
  normal: (level) => `レベル ${level}`,
  hard: (level) => `ハード レベル ${level}`,
  ultra: (level) => `超難問 レベル ${level}`,
};

export function levelTitle(puzzle: Pick<Puzzle, "difficulty" | "level">): string {
  return TITLES[puzzle.difficulty](puzzle.level);
}

/** Clears of earlier levels, enough that this level is open and finishing it opens the next. */
export function priorClears(puzzle: Puzzle): Record<string, { elapsedMs: number; hintsUsed: number }> {
  const batch = Math.floor((puzzle.level - 1) / 10) * 10;
  const needed = puzzle.level % 10 === 0 ? puzzle.level - 1 : batch;
  const cleared: Record<string, { elapsedMs: number; hintsUsed: number }> = {};
  for (let level = 1; level <= needed && level < puzzle.level; level += 1) {
    cleared[`${puzzle.difficulty}-${level}`] = { elapsedMs: 1000, hintsUsed: 0 };
  }
  return cleared;
}

export async function openPuzzle(page: Page, puzzle: Puzzle) {
  await page.addInitScript(
    (payload) => {
      localStorage.setItem("nyandoku-rules-seen", "1");
      localStorage.setItem("nyandoku-save-v2", payload);
    },
    JSON.stringify({
      version: 2,
      settings: {},
      lastPuzzleId: puzzle.id,
      games: {},
      cleared: priorClears(puzzle),
    }),
  );
  await page.goto("/");
  await expect(page.getByRole("heading", { name: levelTitle(puzzle), exact: true })).toBeVisible();
  await expect(page.getByTestId("board")).toBeVisible();
}

export async function placeSolution(page: Page, puzzle: Puzzle) {
  for (let row = 0; row < puzzle.size; row += 1) {
    const col = puzzle.solution[row]!;
    if (puzzle.givens.includes(row * puzzle.size + col)) continue;
    const cell = page.getByTestId(`cell-${row}-${col}`);
    await cell.click();
    await cell.click();
    await expect(cell).toHaveAttribute("data-state", "cat");
  }
}

export async function finishCelebration(page: Page) {
  const celebration = page.getByTestId("clear-celebration");
  const win = page.getByTestId("win-screen");
  await expect(celebration.or(win)).toBeVisible();
  if (await celebration.isVisible()) await celebration.click();
  await expect(win).toBeVisible();
}

export async function expectClearedAndNext(page: Page, puzzle: Puzzle, total: number) {
  await finishCelebration(page);
  await expect(page.getByRole("heading", { name: "クリア！" })).toBeVisible();
  if (puzzle.level >= total) {
    await expect(page.getByText("現在遊べるレベルはすべてクリア済みです。")).toBeVisible();
    return;
  }
  await page.getByTestId("next-level").click();
  await expect(page.getByRole("heading", { name: levelTitle({ difficulty: puzzle.difficulty, level: puzzle.level + 1 }), exact: true })).toBeVisible();
  await expect(page.getByTestId("board")).toBeVisible();
}
