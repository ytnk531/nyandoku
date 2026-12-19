import { readFileSync } from "node:fs";
import type { Puzzle } from "../src/game/types.ts";
import { expect, test } from "./fixture.ts";
import { finishCelebration, placeSolution, saveWith } from "./helpers.ts";
import { skipIntros } from "./seen.ts";

const intro = (JSON.parse(readFileSync(new URL("../src/data/ladder.json", import.meta.url), "utf8")) as { id: string; chapter: string }[]).filter(
  (entry) => entry.chapter === "intro",
);
const load = (id: string) =>
  (["normal", "hard", "ultra", "extra", "extra-2", "extra-3"] as const)
    .flatMap((pack) => JSON.parse(readFileSync(new URL(`../src/data/puzzles-${pack}.json`, import.meta.url), "utf8")) as Puzzle[])
    .find((puzzle) => puzzle.id === id)!;

async function clearWith(page: import("@playwright/test").Page, clearedIds: string[], target: string) {
  await skipIntros(page);
  await page.addInitScript((payload) => localStorage.setItem("nyandoku-save-v3", payload), saveWith(clearedIds));
  await page.goto(`/#/play/${target}`);
  await expect(page.getByTestId("board")).toBeVisible();
  await placeSolution(page, load(target));
  await finishCelebration(page);
}

test("章の終わりが近いと、クリアの画面で残りを数える", async ({ page }) => {
  const target = intro.at(-3)!;
  await clearWith(page, intro.slice(0, -3).map((meta) => meta.id), target.id);
  await expect(page.getByTestId("chapter-goal")).toHaveText("あと2面で、第1章「入門」をすべてクリアです。");
});

test("章の最後の1面をクリアすると、章をクリアしたと出る", async ({ page }) => {
  const target = intro.at(-1)!;
  await clearWith(page, intro.slice(0, -1).map((meta) => meta.id), target.id);
  await expect(page.getByTestId("chapter-goal")).toHaveText("第1章「入門」をすべてクリアしました！ ボーナス +30");
  const earned = await page.evaluate(() => (JSON.parse(localStorage.getItem("nyandoku-save-v3")!) as { wallet: { earnedLog: { puzzleId: string; points: number }[] } }).wallet.earnedLog);
  expect(earned.filter((entry) => entry.puzzleId === "chapter-intro")).toEqual([expect.objectContaining({ points: 30 })]);
});

test("レベル一覧に、章のクリアの進み具合が出る", async ({ page }) => {
  await skipIntros(page);
  await page.addInitScript((payload) => localStorage.setItem("nyandoku-save-v3", payload), saveWith(intro.slice(0, 3).map((entry) => entry.id)));
  await page.goto("/#/levels/intro");
  await expect(page.getByTestId("chapter-progress")).toContainText("クリア 3/5");
  await expect(page.getByRole("progressbar", { name: "この章のクリア" })).toHaveAttribute("aria-valuenow", "3");
});
