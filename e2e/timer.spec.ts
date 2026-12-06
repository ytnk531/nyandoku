import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import type { Puzzle } from "../src/game/types.ts";
import { expect, test } from "./fixture.ts";
import { autoMarkOff, openPuzzle, touchTap } from "./helpers.ts";

const PUZZLES = JSON.parse(readFileSync(new URL("../src/data/puzzles-normal.json", import.meta.url), "utf8")) as Puzzle[];
const puzzle = PUZZLES.find((item) => item.id === "normal-1")!;

/** Stand in for switching apps: the page reports itself hidden, then visible again. */
async function setHidden(page: Page, hidden: boolean) {
  await page.evaluate((value) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (value ? "hidden" : "visible") });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => value });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
}

const storedElapsed = (page: Page) =>
  page.evaluate((id) => {
    window.dispatchEvent(new Event("pagehide"));
    return JSON.parse(localStorage.getItem("nyandoku-save-v3") ?? "{}").games?.[id]?.elapsedMs as number | undefined;
  }, puzzle.id);

test("アプリを離れていたあいだは、クリアタイムに数えない", async ({ page }) => {
  await page.clock.install();
  await openPuzzle(page, puzzle);
  await autoMarkOff(page);
  const empty = puzzle.regions.findIndex((_, index) => !puzzle.givens.includes(index) && !puzzle.solution.some((col, row) => row * puzzle.size + col === index));
  await touchTap(page, `cell-${Math.floor(empty / puzzle.size)}-${empty % puzzle.size}`, 1);
  await page.clock.runFor(20_000);

  await setHidden(page, true);
  await page.clock.runFor(3_600_000);
  await setHidden(page, false);
  await page.clock.runFor(10_000);

  const elapsed = await storedElapsed(page);
  expect(elapsed).toBeGreaterThanOrEqual(25_000);
  expect(elapsed).toBeLessThan(60_000);
});
