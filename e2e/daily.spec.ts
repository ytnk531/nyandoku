import { readFileSync } from "node:fs";
import type { Puzzle } from "../src/game/types.ts";
import { dailyPoints, dailyPuzzle, pickSource } from "../src/game/daily.ts";
import { expect, test } from "./fixture.ts";
import { finishCelebration, LADDER, placeSolution, saveWith, storedPoints } from "./helpers.ts";
import { skipIntros } from "./seen.ts";
import { artifactShot } from "./shots.ts";

/** A clear with no mistakes keeps all 3 ねこ缶, 2 points each (src/game/points.ts treatBonus). */
const ALL_CANS = 3 * 2;

const all = (["normal", "hard", "ultra", "extra", "extra-2", "extra-3"] as const).flatMap((pack) => JSON.parse(readFileSync(new URL(`../src/data/puzzles-${pack}.json`, import.meta.url), "utf8")) as Puzzle[]);

test("今日の1問をホームから遊び、クリアすると連続日数とポイントが付き、ホームでクリア済みになる", async ({ page }) => {
  await skipIntros(page);
  await page.goto("/#/");
  const card = page.getByTestId("daily");
  await expect(card).toHaveAttribute("data-done", "false");
  await expect(page.getByTestId("daily-dot")).toBeVisible();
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
  await expect(page.getByTestId("daily-streak")).toHaveText(`連続1日・明日は +${dailyPoints(2)}`);
  await expect(page.getByTestId("rating-row")).toHaveCount(0);
  await expect(page.getByTestId("awarded-points")).toHaveText(`+${dailyPoints(1) + ALL_CANS}`);
  expect(await storedPoints(page)).toBe(dailyPoints(1) + ALL_CANS);
  await page.screenshot({ path: artifactShot("daily-clear.png") });

  await page.getByTestId("clear-to-home").click();
  await expect(page.getByTestId("daily")).toHaveAttribute("data-done", "true");
  await expect(page.getByTestId("daily-note")).toContainText("クリア済み・連続1日");
  await expect(page.getByTestId("daily-dot")).toHaveCount(0);
  // A ladder clear is not counted: level 1 is still the one to start.
  await expect(page.getByTestId("continue-level")).toContainText("レベル 1");
});

test("ブラウザがインストールを勧められるとき、今日の1問のクリア後にホーム画面に置くボタンが出る", async ({ page }) => {
  await skipIntros(page);
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto("/#/daily");
  await expect(page.getByRole("heading", { name: "今日の1問" })).toBeVisible();
  const day = await page.evaluate(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  const daily = dailyPuzzle(day, all.find((p) => p.id === pickSource(day, LADDER.slice(0, 5)))!);
  await page.evaluate(() => {
    const event = new Event("beforeinstallprompt") as Event & { prompt: () => Promise<void> };
    event.prompt = async () => {
      (window as unknown as { prompted: boolean }).prompted = true;
    };
    window.dispatchEvent(event);
  });
  await expect(page.getByTestId("daily-install")).toHaveCount(0);
  await placeSolution(page, daily);
  await finishCelebration(page);
  const install = page.getByTestId("daily-install");
  await expect(install).toHaveText("ホーム画面に置いて、明日もすぐ開く");
  await page.screenshot({ path: artifactShot("daily-install.png") });
  await install.click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { prompted?: boolean }).prompted)).toBe(true);
  await expect(install).toHaveCount(0);
});

test.describe("iPhone の Safari", () => {
  test.use({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" });

  test("今日の1問のクリア後に、共有ボタンからホーム画面に置く案内が出る", async ({ page }) => {
    await skipIntros(page);
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto("/#/daily");
    await expect(page.getByRole("heading", { name: "今日の1問" })).toBeVisible();
    const day = await page.evaluate(() => {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    });
    await expect(page.getByTestId("ios-install-hint")).toHaveCount(0);
    await placeSolution(page, dailyPuzzle(day, all.find((p) => p.id === pickSource(day, LADDER.slice(0, 5)))!));
    await finishCelebration(page);
    await expect(page.getByTestId("ios-install-hint")).toContainText("ホーム画面に追加");
    await page.screenshot({ path: artifactShot("daily-ios-hint.png") });
  });
});

test("開いたまま日付が変わると、戻ってきたときにホームが新しい日の1問を出す", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 6, 23, 58, 0) });
  await skipIntros(page);
  await page.addInitScript((payload) => localStorage.setItem("nyandoku-save-v3", payload), saveWith(LADDER.slice(0, 5), { daily: { "2026-12-06": { source: LADDER[0], clearedAt: "2026-12-06T14:00:00.000Z" } } }));
  await page.goto("/#/");
  await expect(page.getByTestId("daily")).toHaveAttribute("data-done", "true");
  await page.clock.fastForward("03:00");
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByTestId("daily")).toHaveAttribute("data-done", "false");
  await expect(page.getByTestId("daily-note")).toContainText("今日の分がまだです");
});
