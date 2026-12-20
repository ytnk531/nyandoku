import { readFileSync } from "node:fs";
import type { Puzzle } from "../src/game/types.ts";
import { expect, test } from "./fixture.ts";
import { finishCelebration, LADDER, levelTitle, placeSolution, saveWith } from "./helpers.ts";
import { skipIntros } from "./seen.ts";
import { artifactShot } from "./shots.ts";

const puzzles = (["normal", "hard", "ultra", "extra", "extra-2", "extra-3"] as const).flatMap(
  (pack) => JSON.parse(readFileSync(new URL(`../src/data/puzzles-${pack}.json`, import.meta.url), "utf8")) as Puzzle[],
);
const scores = JSON.parse(readFileSync(new URL("../src/data/level-scores.json", import.meta.url), "utf8")) as Record<string, { difficulty?: number }>;

const CHAPTERS_OF = (JSON.parse(readFileSync(new URL("../src/data/ladder.json", import.meta.url), "utf8")) as { chapter: string }[]).map((entry) => entry.chapter);

/** src/game/points.ts awardFor for a clean first clear in the first two chapters (no chapter bonus): all 3 ねこ缶 left, 2 points each. */
function awardFor(puzzle: Puzzle): number {
  const difficulty = scores[puzzle.id]?.difficulty;
  const bonus = difficulty === undefined ? 0 : Math.max(0, Math.round((difficulty - 20) * 0.6));
  return 10 + bonus + Math.max(0, puzzle.size - 6) * 3 + 3 * 2;
}

test("初めてのクリアでポイントが増え、選んだねこと小物が盤に残る", async ({ page }) => {
  test.setTimeout(180_000);
  const first = puzzles.find((puzzle) => puzzle.id === "normal-1");
  expect(first).toBeTruthy();
  await page.addInitScript(() => {
    localStorage.setItem("nyandoku-rules-seen", "1");
  });
  await page.goto("/#/play/normal-1");
  await expect(page.getByRole("heading", { name: levelTitle(first!), exact: true })).toBeVisible();

  let expected = 0;
  for (let level = 1; level <= 8; level += 1) {
    const puzzle = puzzles.find((item) => item.id === LADDER[level - 1]);
    expect(puzzle).toBeTruthy();
    await placeSolution(page, puzzle!);
    const gain = awardFor(puzzle!);
    await expect(page.getByTestId("clear-points")).toHaveText(`+${gain}`);
    await finishCelebration(page);
    expected += gain;
    // The last intro level also pays the chapter's bonus (points.ts CHAPTER_CLEAR_BONUS).
    if (CHAPTERS_OF[level - 1] === "intro" && CHAPTERS_OF[level] !== "intro") expected += 30;
    if (level < 8) {
      await page.getByTestId("next-level").click();
      await expect(page.getByRole("heading", { name: levelTitle({ id: LADDER[level]! }), exact: true })).toBeVisible();
    }
  }

  // Points and the cat room live on home.
  await page.getByTestId("back").click();
  await page.getByTestId("back").click();
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await expect(page.getByTestId("paw-points")).toHaveText(String(expected));
  await page.getByTestId("cat-room-open").click();
  await expect(page.getByTestId("cat-grid")).toBeVisible();
  const grid = await page.getByTestId("cat-grid").boundingBox();
  const viewport = page.viewportSize();
  expect(grid).toBeTruthy();
  expect(viewport).toBeTruthy();
  expect(grid!.y + grid!.height).toBeLessThanOrEqual(viewport!.height);
  await page.getByTestId("avatar-chatora").click();
  await page.getByTestId("avatar-buy").click();
  await page.getByTestId("avatar-chatora").click();
  await expect(page.getByTestId("avatar-chatora")).toHaveAttribute("data-selected", "true");

  await page.getByTestId("tab-style").click();
  await expect(page.getByTestId("style-preview")).toBeVisible();
  const items = await page.getByTestId("item-grid").boundingBox();
  expect(items).toBeTruthy();
  expect(items!.y + items!.height).toBeLessThanOrEqual(viewport!.height);
  await page.getByTestId("item-collar-red-bell").click();
  await page.getByTestId("avatar-buy").click();
  await page.getByTestId("item-collar-red-bell").click();
  await expect(page.getByTestId("item-collar-red-bell")).toHaveAttribute("data-equipped", "true");
  await page.screenshot({ path: artifactShot("cat-room-pixel7.png") });
  await page.getByTestId("cat-room-close").click();
  await expect(page.locator("[data-avatar='chatora']").first()).toBeVisible();
  await expect(page.locator("[data-item='collar-red-bell']").first()).toBeVisible();
  await page.screenshot({ path: artifactShot("board-chatora-pixel7.png") });

  await page.reload();
  await expect(page.locator("[data-avatar='chatora']").first()).toBeVisible();
  await expect(page.locator("[data-item='collar-red-bell']").first()).toBeVisible();
  await expect(page.getByTestId("paw-points")).toHaveText(String(expected - 80 - 40));
});

test("ねこ部屋の確認を閉じたり解放したりすると、フォーカスは選んだねこに戻る", async ({ page }) => {
  await skipIntros(page);
  await page.addInitScript((payload) => localStorage.setItem("nyandoku-save-v3", payload), saveWith(LADDER.slice(0, 1), { wallet: { points: 5000, earnedLog: [] } }));
  await page.goto("/#/");
  await page.getByTestId("cat-room-open").click();
  const cat = page.getByTestId("cat-grid").getByRole("button").nth(1);
  const id = await cat.getAttribute("data-testid");
  await cat.focus();
  await page.keyboard.press("Enter");
  await page.getByTestId("avatar-cancel").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("avatar-confirm")).toHaveCount(0);
  await expect(page.getByTestId(id!)).toBeFocused();
  await page.keyboard.press("Enter");
  await page.getByTestId("avatar-buy").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("avatar-confirm")).toHaveCount(0);
  await expect(page.getByTestId(id!)).toBeFocused();
});
