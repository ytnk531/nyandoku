import { readFileSync } from "node:fs";
import type { Puzzle } from "../src/game/types.ts";
import { expect, test } from "./fixture.ts";
import { finishCelebration, hashOf, openPuzzle, placeSolution, storedPoints } from "./helpers.ts";

const PUZZLES = JSON.parse(readFileSync(new URL("../src/data/puzzles-normal.json", import.meta.url), "utf8")) as Puzzle[];
const puzzle = PUZZLES.find((item) => item.id === "normal-1")!;

type Stored = { progress: { cleared: Record<string, { firstClearedAt: string; bestMs?: number }> }; wallet: { earnedLog: { puzzleId: string }[] } };
const stored = (page: import("@playwright/test").Page) => page.evaluate(() => JSON.parse(localStorage.getItem("nyandoku-save-v3") ?? "{}") as Stored);

test("クリアした問題はもう一度遊べて、記録は残り、ポイントは二度もらえない", async ({ page }) => {
  await openPuzzle(page, puzzle);
  await placeSolution(page, puzzle);
  await finishCelebration(page);
  await expect(page.getByTestId("awarded-points")).toBeVisible();
  const points = await storedPoints(page);
  const first = await stored(page);
  const clear = first.progress.cleared[hashOf(puzzle.id)];
  expect(clear?.firstClearedAt).toBeTruthy();

  // Leave and come back: nothing was cleared on this visit, so the board opens blank and ready
  // to play, with no clear screen. (A reload would rerun the init script that seeds the save, so
  // go home and back in the page.)
  await page.evaluate(() => (location.hash = "#/"));
  await expect(page.getByTestId("board")).toHaveCount(0);
  await page.evaluate((id) => (location.hash = `#/play/${id}`), puzzle.id);
  await expect(page.getByTestId("play-tools")).toBeVisible();
  await expect(page.getByTestId("action-dock")).toHaveCount(0);
  await expect(page.getByTestId("win-screen")).toHaveCount(0);
  for (let row = 0; row < puzzle.size; row += 1) {
    const col = puzzle.solution[row]!;
    if (puzzle.givens.includes(row * puzzle.size + col)) continue;
    await expect(page.getByTestId(`cell-${row}-${col}`)).not.toHaveAttribute("data-state", "cat");
  }
  // Opening it is not a clear: the play log gets no second clear.
  const clearsLogged = () =>
    page.evaluate(() => {
      const log = JSON.parse(localStorage.getItem("nyandoku-playlog-v1") ?? "{\"attempts\":[]}") as { attempts: { outcome?: string }[] };
      return log.attempts.filter((attempt) => attempt.outcome === "clear").length;
    });
  await expect.poll(clearsLogged).toBe(1);

  await placeSolution(page, puzzle);
  await finishCelebration(page);
  await expect(page.getByTestId("clear-time")).toBeVisible();
  await expect(page.getByTestId("awarded-points")).toHaveCount(0);
  await expect(page.getByTestId("clear-best")).toBeVisible();
  expect(await storedPoints(page)).toBe(points);
  const after = await stored(page);
  const again = after.progress.cleared[hashOf(puzzle.id)];
  expect(again?.firstClearedAt).toBe(clear?.firstClearedAt);
  expect(again?.bestMs).toBeLessThanOrEqual(clear?.bestMs ?? Infinity);
  expect(after.wallet.earnedLog.filter((entry) => entry.puzzleId === hashOf(puzzle.id))).toHaveLength(1);
});

test("同じ画面で初クリアのあとにもう一度遊んでも、ポイントの表示は出ない", async ({ page }) => {
  await openPuzzle(page, puzzle);
  await placeSolution(page, puzzle);
  await finishCelebration(page);
  const points = await storedPoints(page);
  await page.getByTestId("replay").click();
  await placeSolution(page, puzzle);
  await finishCelebration(page);
  await expect(page.getByTestId("awarded-points")).toHaveCount(0);
  expect(await storedPoints(page)).toBe(points);
});
