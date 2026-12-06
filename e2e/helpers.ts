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
  await page.goto(`/#/play/${puzzle.id}`);
  await expect(page.getByRole("heading", { name: levelTitle(puzzle), exact: true })).toBeVisible();
  await expect(page.getByTestId("board")).toBeVisible();
}

export async function touchTap(page: Page, testId: string, times: 1 | 2) {
  const cell = page.getByTestId(testId);
  await cell.scrollIntoViewIfNeeded();
  const box = await cell.boundingBox();
  if (!box) throw new Error(`${testId} has no box`);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.evaluate(
    ({ x, y, times }) => {
      const board = document.querySelector("[data-testid='board']");
      if (!board) throw new Error("no board");
      const fire = (type: string) => {
        board.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            composed: true,
            pointerId: 1,
            pointerType: "touch",
            isPrimary: true,
            clientX: x,
            clientY: y,
            button: 0,
            buttons: type === "pointerdown" ? 1 : 0,
          }),
        );
      };
      for (let count = 0; count < times; count += 1) {
        fire("pointerdown");
        fire("pointerup");
      }
    },
    { x, y, times },
  );
}

export async function placeSolution(page: Page, puzzle: Puzzle) {
  for (let row = 0; row < puzzle.size; row += 1) {
    const col = puzzle.solution[row]!;
    if (puzzle.givens.includes(row * puzzle.size + col)) continue;
    const id = `cell-${row}-${col}`;
    await touchTap(page, id, 2);
    await expect(page.getByTestId(id)).toHaveAttribute("data-state", "cat");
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

/** Paw points in the stored save (the play screen doesn't show them; home does). */
export async function storedPoints(page: Page): Promise<number> {
  return page.evaluate(() => (JSON.parse(localStorage.getItem("nyandoku-save-v3") ?? "{}") as { wallet?: { points?: number } }).wallet?.points ?? 0);
}

/** Turn off "自動で×" and "固定ネコのまわりに×" so a test sees only the cells it taps. */
export async function autoMarkOff(page: Page) {
  await settingsOff(page, [/自動で×/, /固定ネコのまわりに×/]);
}

/** Turn off "固定ネコのまわりに×" so an untouched board starts empty again. */
export async function givenMarksOff(page: Page) {
  await settingsOff(page, [/固定ネコのまわりに×/]);
}

async function settingsOff(page: Page, names: RegExp[]) {
  await page.getByRole("button", { name: "設定" }).click();
  for (const name of names) {
    const row = page.getByRole("button", { name });
    if ((await row.getAttribute("aria-pressed")) === "true") await row.click();
    await expect(row).toHaveAttribute("aria-pressed", "false");
  }
  await page.getByRole("button", { name: "とじる" }).click();
}
