import { readFileSync } from "node:fs";
import type { Puzzle } from "../src/game/types.ts";
import { dailyPoints, dailyPuzzle, pickSource } from "../src/game/daily.ts";
import { expect, test } from "./fixture.ts";
import { finishCelebration, LADDER, placeSolution, storedPoints } from "./helpers.ts";
import { skipIntros } from "./seen.ts";
import { artifactShot } from "./shots.ts";

const all = (["normal", "hard", "ultra"] as const).flatMap((pack) => JSON.parse(readFileSync(new URL(`../src/data/puzzles-${pack}.json`, import.meta.url), "utf8")) as Puzzle[]);

test("今日の1問をホームから遊び、クリアすると連続日数とポイントが付き、ホームでクリア済みになる", async ({ page }) => {
  await skipIntros(page);
  await page.goto("/#/");
  const card = page.getByTestId("daily");
  await expect(card).toHaveAttribute("data-done", "false");
  await expect(page.getByTestId("daily-note")).toContainText("毎日かわる");
  await page.screenshot({ path: artifactShot("daily-home.png") });

  const day = await page.evaluate(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  expect(day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  const sourceId = pickSource(day, LADDER.slice(0, 5))!;
  const daily = dailyPuzzle(day, all.find((p) => p.id === sourceId)!);

  await card.click();
  await expect(page).toHaveURL(/#\/daily$/);
  await expect(page.getByRole("heading", { name: "今日の1問" })).toBeVisible();
  await expect(page.getByTestId("difficulty-label")).toHaveText("連続1日目");
  await placeSolution(page, daily);
  await finishCelebration(page);
  await expect(page.getByTestId("daily-streak")).toContainText("連続1日");
  await expect(page.getByTestId("rating-row")).toHaveCount(0);
  await expect(page.getByTestId("awarded-points")).toHaveText(`+${dailyPoints(1)}`);
  expect(await storedPoints(page)).toBe(dailyPoints(1));
  await page.screenshot({ path: artifactShot("daily-clear.png") });

  await page.getByTestId("clear-to-home").click();
  await expect(page.getByTestId("daily")).toHaveAttribute("data-done", "true");
  await expect(page.getByTestId("daily-note")).toContainText("クリア済み・連続1日");
  // A ladder clear is not counted: level 1 is still the one to start.
  await expect(page.getByTestId("continue-level")).toContainText("レベル 1");
});
