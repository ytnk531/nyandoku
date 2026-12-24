import { expect, test } from "./fixture.ts";
import { readFileSync } from "node:fs";
import type { Puzzle } from "../src/game/types.ts";
import { finishCelebration, LADDER, levelTitle, placeSolution } from "./helpers.ts";
import { EVERY_SCENE } from "./scenes.ts";
import { skipIntros } from "./seen.ts";

// The browser's back and forward walk the same screens as the app's own back button:
// home ── levels/<chapter> ── play/<id>. However a screen was reached (a link, a reload,
// the app's back button, a sheet opened and closed), one back press is one screen up.

test.beforeEach(async ({ page }) => {
  await skipIntros(page);
});

const home = (page: import("@playwright/test").Page) => expect(page.getByTestId("home-screen")).toBeVisible();
const levels = (page: import("@playwright/test").Page) => expect(page.getByTestId("levels-screen")).toBeVisible();
const board = (page: import("@playwright/test").Page) => expect(page.getByTestId("board")).toBeVisible();

test("問題へのリンクから開いても、ブラウザの戻るはレベル一覧→ホームの順、進むはその逆", async ({ page }) => {
  await page.goto(`/#/play/${LADDER[1]}`);
  await board(page);
  await page.goBack();
  await levels(page);
  await expect(page).toHaveURL(/#\/levels\/intro$/);
  await page.goBack();
  await home(page);
  await page.goForward();
  await levels(page);
  await page.goForward();
  await board(page);
});

test("リンクから開いた問題でアプリの戻るを押したあと、ブラウザの戻るはホームへ", async ({ page }) => {
  await page.goto(`/#/play/${LADDER[1]}`);
  await board(page);
  await page.getByTestId("back").click();
  await levels(page);
  await page.goBack();
  await home(page);
  await page.goForward();
  await levels(page);
});

test("レベル一覧へのリンクからアプリの戻るでホームへ出たら、ブラウザの進むで一覧に戻れる", async ({ page }) => {
  await page.goto("/#/levels/pair");
  await levels(page);
  await page.getByTestId("back").click();
  await home(page);
  await page.goForward();
  await levels(page);
  await expect(page).toHaveURL(/#\/levels\/pair$/);
});

test("ロック中のレベルのリンクで一覧に戻されたあと、ブラウザの戻るはホームへ", async ({ page }) => {
  await page.goto("/#/play/normal-30");
  await levels(page);
  await page.goBack();
  await home(page);
});

test("続きから遊んでアプリの戻るでホームへ出たら、ブラウザの進むで問題に戻れる", async ({ page }) => {
  await page.goto("/#/");
  await home(page);
  await page.getByTestId("continue").click();
  await board(page);
  await page.getByTestId("back").click();
  await home(page);
  await page.goForward();
  await board(page);
  await page.goBack();
  await home(page);
});

test("ボタンで閉じたシートの跡を進むで踏んでも、次の画面からの戻るは1回で前の画面へ", async ({ page }) => {
  await page.goto("/#/");
  await home(page);
  await page.getByTestId("settings").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "とじる" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // The closed sheet's entry is ahead; stepping onto it changes nothing on screen.
  await page.goForward();
  await page.waitForTimeout(300);
  await home(page);
  await page.getByTestId("home-chapter-intro").click();
  await levels(page);
  await page.goBack();
  await home(page);
  await expect.poll(() => page.evaluate(() => "nyandokuSheet" in ((window.history.state as object | null) ?? {}))).toBe(false);
  await page.goForward();
  await levels(page);
});

test("クリア後のおすすめから今日の1問へ移ると、ブラウザの戻るもアプリの戻るもホームへ", async ({ page }) => {
  await EVERY_SCENE.find((scene) => scene.name === "クリア 今日の1問へのおすすめ")!.open(page);
  await page.getByTestId("daily-nudge").click();
  await expect(page).toHaveURL(/#\/daily$/);
  await board(page);
  await page.goBack();
  await home(page);
  await page.goForward();
  await board(page);
  await page.getByTestId("back").click();
  await home(page);
});

const PUZZLES = (["normal", "hard", "ultra", "extra", "extra-2", "extra-3"] as const).flatMap(
  (pack) => JSON.parse(readFileSync(new URL(`../src/data/puzzles-${pack}.json`, import.meta.url), "utf8")) as Puzzle[],
);
const ladder = (step: number) => PUZZLES.find((puzzle) => puzzle.id === LADDER[step])!;

// Reported 2026-12-10: after playing a few levels in a row, one back press jumped all the way
// to the level list (次のレベル replaced the entry), so back went much further than one screen.
test("次のレベルへ進んだあと、ブラウザの戻るは1つ前のレベルへ、アプリの戻るはレベル一覧へ", async ({ page }) => {
  const [first, second, third] = [ladder(0), ladder(1), ladder(2)];
  await page.goto("/#/");
  await home(page);
  await page.getByTestId("home-chapter-intro").click();
  await levels(page);
  await page.getByTestId(`level-${first.id}`).click();
  for (const puzzle of [first, second]) {
    await board(page);
    await placeSolution(page, puzzle);
    await finishCelebration(page);
    await page.getByTestId("next-level").click();
  }
  await expect(page.getByRole("heading", { name: levelTitle(third), exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: levelTitle(second), exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: levelTitle(first), exact: true })).toBeVisible();
  await page.goForward();
  await page.goForward();
  await expect(page.getByRole("heading", { name: levelTitle(third), exact: true })).toBeVisible();
  // The screen's own back goes up to the list, and the browser's back from there goes home.
  await page.getByTestId("back").click();
  await levels(page);
  await page.goBack();
  await home(page);
});

test("章を切り替えたあと、ブラウザの戻るは前の章の一覧へ", async ({ page }) => {
  await page.goto("/#/levels/intro");
  await levels(page);
  await page.getByTestId("chapter-pair").click();
  await expect(page).toHaveURL(/#\/levels\/pair$/);
  await page.goBack();
  await expect(page).toHaveURL(/#\/levels\/intro$/);
  await levels(page);
});
