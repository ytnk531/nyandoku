import { readFileSync } from "node:fs";
import type { Puzzle } from "../src/game/types.ts";
import { expect, test } from "./fixture.ts";
import { finishCelebration, hashOf, levelTitle, placeSolution, saveWith, touchTap } from "./helpers.ts";
import { skipIntros } from "./seen.ts";

const PUZZLES = JSON.parse(readFileSync(new URL("../src/data/puzzles-normal.json", import.meta.url), "utf8")) as Puzzle[];
const puzzle = PUZZLES.find((item) => item.id === "normal-1")!;

async function open(page: import("@playwright/test").Page, bestMs: number | null) {
  await skipIntros(page);
  const cleared = bestMs === null ? {} : { [hashOf(puzzle.id)]: { firstClearedAt: "2026-12-06T00:00:00.000Z", bestMs } };
  const save = JSON.parse(saveWith([])) as { progress: Record<string, unknown> };
  save.progress.cleared = cleared;
  await page.addInitScript((payload) => localStorage.setItem("nyandoku-save-v3", payload), JSON.stringify(save));
  await page.goto(`/#/play/${puzzle.id}`);
  await expect(page.getByRole("heading", { name: levelTitle(puzzle), exact: true })).toBeVisible();
  await expect(page.getByTestId("board")).toBeVisible();
}

test("前より速く解くと、クリア画面に自己ベスト更新と前のタイムが出る", async ({ page }) => {
  await open(page, 3_600_000);
  await placeSolution(page, puzzle);
  await finishCelebration(page);
  await expect(page.getByTestId("clear-best")).toHaveAttribute("data-best", "new");
  await expect(page.getByTestId("clear-best")).toContainText("自己ベスト更新！（前 1:00:00）");
});

test("はじめてのクリアでは自己ベストの行は出ない", async ({ page }) => {
  await open(page, null);
  await placeSolution(page, puzzle);
  await finishCelebration(page);
  await expect(page.getByTestId("clear-time")).toBeVisible();
  await expect(page.getByTestId("clear-best")).toHaveCount(0);
});

test("置いたねこは、ぴょんと着地する", async ({ page }) => {
  await open(page, null);
  const row = 0;
  const col = puzzle.solution[row]!;
  test.skip(puzzle.givens.includes(row * puzzle.size + col), "row 0 is a fixed cat");
  await touchTap(page, `cell-${row}-${col}`, 2);
  await expect(page.getByTestId(`cell-${row}-${col}`)).toHaveAttribute("data-state", "cat");
  await expect(page.getByTestId(`cell-${row}-${col}`).getByTestId("cat-landed")).toHaveCount(1);
});
