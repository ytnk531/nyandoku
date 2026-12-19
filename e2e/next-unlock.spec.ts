import { readFileSync } from "node:fs";
import type { Puzzle } from "../src/game/types.ts";
import { dayKey } from "../src/game/daily.ts";
import { expect, test } from "./fixture.ts";
import { finishCelebration, LADDER, placeSolution, saveWith } from "./helpers.ts";
import { skipIntros } from "./seen.ts";

const all = (["normal", "hard", "ultra", "extra", "extra-2", "extra-3"] as const).flatMap((pack) => JSON.parse(readFileSync(new URL(`../src/data/puzzles-${pack}.json`, import.meta.url), "utf8")) as Puzzle[]);
const byId = (id: string) => all.find((p) => p.id === id)!;

async function clearFirst(page: import("@playwright/test").Page, dailyDone: boolean, cleared: string[] = [], target = "normal-1") {
  await skipIntros(page);
  const today = dayKey(new Date());
  const save = saveWith(cleared, dailyDone ? { daily: { [today]: { source: "normal-1", clearedAt: new Date().toISOString(), ms: 1000 } } } : {});
  await page.addInitScript((payload) => {
    if (!sessionStorage.getItem("seeded")) {
      localStorage.setItem("nyandoku-save-v3", payload);
      sessionStorage.setItem("seeded", "1");
    }
  }, save);
  await page.goto(`/#/play/${target}`);
  await expect(page.getByTestId("board")).toBeVisible();
  await placeSolution(page, byId(target));
  await finishCelebration(page);
}

test("クリアすると、次の10レベルが開くまでの残りが出る（はじめの10面は今日の1問へ誘わない）", async ({ page }) => {
  // The first level of the attack chapter: the intro's own countdown would take the place of this line.
  await clearFirst(page, false, [], LADDER[5]!);
  await expect(page.getByTestId("next-unlock")).toHaveText("あと9面クリアで、次の10レベルが開きます。");
  await expect(page.getByTestId("daily-nudge")).toHaveCount(0);
});

test("今日の1問がまだで、近い目標が無いときは、クリアの画面から今日の1問へ誘う", async ({ page }) => {
  // 11 clears, then the 19th level (pair chapter): no unlock and no chapter end close by.
  await clearFirst(page, false, LADDER.slice(0, 11), LADDER[18]!);
  await expect(page.getByTestId("next-unlock")).toHaveCount(0);
  await page.getByTestId("daily-nudge").click();
  await expect(page).toHaveURL(/#\/daily$/);
  await expect(page.getByRole("heading", { name: "今日の1問" })).toBeVisible();
});
