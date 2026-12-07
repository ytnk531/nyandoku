import { expect, test } from "./fixture.ts";
import { LADDER } from "./helpers.ts";
import { SCENES } from "./scenes.ts";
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
  await SCENES.find((scene) => scene.name === "クリア 今日の1問へのおすすめ")!.open(page);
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
