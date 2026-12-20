import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { parseRandomId, RANDOM_POINTS, randomPuzzle, type RandomPool } from "../src/game/random-pool.ts";
import { expect, test } from "./fixture.ts";
import { finishCelebration, LADDER, placeSolution, saveWith, storedPoints } from "./helpers.ts";
import { skipIntros } from "./seen.ts";
import { artifactShot } from "./shots.ts";

/** A clear with no mistakes keeps all 3 ねこ缶, 2 points each (src/game/points.ts treatBonus). */
const ALL_CANS = 3 * 2;

const pool = JSON.parse(readFileSync(new URL("../src/data/random-pool.json", import.meta.url), "utf8")) as RandomPool;

async function shownPuzzle(page: Page) {
  await expect(page).toHaveURL(/#\/random\/random-/);
  const id = decodeURIComponent(page.url().split("#/random/")[1]!);
  return randomPuzzle(parseRandomId(id)!, pool)!;
}

test("ランダムで問題を出して解くとポイントが付き、次の問題で今日の残りが減る", async ({ page }) => {
  await skipIntros(page);
  await page.addInitScript((payload) => localStorage.setItem("nyandoku-save-v3", payload), saveWith(LADDER.slice(0, 60)));
  await page.goto("/#/");
  await expect(page.getByTestId("random-note")).toHaveText("今日あと10問");
  await page.getByTestId("random").click();
  await expect(page).toHaveURL(/#\/random$/);
  await expect(page.getByTestId("random-tier-pair")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("random-left")).toHaveText("今日はあと10問");
  await page.screenshot({ path: artifactShot("random-list.png") });

  await page.getByTestId("random-draw").click();
  const puzzle = await shownPuzzle(page);
  await expect(page.getByTestId("board")).toBeVisible();
  await expect(page.getByTestId("difficulty-label")).toHaveText("中級");
  await placeSolution(page, puzzle);
  await finishCelebration(page);
  await expect(page.getByTestId("awarded-points")).toHaveText(`+${RANDOM_POINTS.pair + ALL_CANS}`);
  await expect(page.getByTestId("rating-row")).toHaveCount(0);
  expect(await storedPoints(page)).toBe(RANDOM_POINTS.pair + ALL_CANS);

  await page.getByTestId("random-next").click();
  const second = await shownPuzzle(page);
  expect(second.id).not.toBe(puzzle.id);
  // Back from the second board goes up to the list, past the first board.
  await page.getByTestId("back").click();
  await expect(page).toHaveURL(/#\/random$/);
  await expect(page.getByTestId("random-left")).toHaveText("今日はあと8問");
  await expect(page.getByTestId("random-board")).toHaveCount(2);
  await expect(page.getByTestId("random-board").nth(1)).toHaveAttribute("data-cleared", "true");
});

test("今日の10問を出し終えると出せず、出していない問題の番地を打っても開かない", async ({ page }) => {
  await skipIntros(page);
  // The browser runs in this machine's time zone.
  const d = new Date();
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const random: Record<string, { day: string; at: string }> = {};
  for (let i = 0; i < 10; i += 1) random[`random-pair-${i}-0-${i}`] = { day, at: `2026-12-17T00:00:0${i}.000Z` };
  await page.addInitScript((payload) => localStorage.setItem("nyandoku-save-v3", payload), saveWith(LADDER.slice(0, 60), { random }));
  await page.goto("/#/random");
  await expect(page.getByTestId("random-draw")).toBeDisabled();
  await expect(page.getByTestId("random-left")).toHaveText("また明日、新しく10問出せます");
  await page.goto("/#/random/random-pair-11-0-1");
  await expect(page).toHaveURL(/#\/random$/);
  await page.getByTestId("random-board").nth(6).click();
  await expect(page.getByTestId("board")).toBeVisible();
  await expect(page.getByTestId("board")).toBeVisible();
});

test("中級に届く前は、中級のランダムは選べない", async ({ page }) => {
  await skipIntros(page);
  await page.goto("/#/random");
  await expect(page.getByTestId("random-tier-pair")).toBeDisabled();
  await expect(page.getByTestId("random-draw")).toBeDisabled();
});
