import { expect, test } from "./fixture.ts";
import { skipIntros } from "./seen.ts";

test.beforeEach(async ({ page }) => {
  await skipIntros(page);
  await page.goto("/#/");
  await expect(page.getByTestId("home-screen")).toBeVisible();
});

test("戻るジェスチャーで設定を閉じ、ホームに残る", async ({ page }) => {
  await page.getByTestId("settings").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await expect(page).toHaveURL(/#\/$/);
});

test("ボタンで閉じたあとの戻るは、ふだんどおり前の画面へ", async ({ page }) => {
  await page.getByTestId("continue").click();
  await expect(page.getByTestId("board")).toBeVisible();
  await page.getByTestId("settings").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "とじる" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goBack();
  await expect(page.getByTestId("home-screen")).toBeVisible();
});

test("設定から遊び方に移っても、戻るで遊び方を閉じてホームに残る", async ({ page }) => {
  await page.getByTestId("settings").click();
  await page.getByTestId("settings-rules").click();
  await expect(page.getByRole("dialog")).toContainText("遊び方");
  await page.waitForTimeout(700);
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByTestId("home-screen")).toBeVisible();
});

test("戻るでねこ部屋を閉じる", async ({ page }) => {
  await page.getByTestId("cat-room-open").click();
  await expect(page.getByTestId("cat-grid")).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId("cat-grid")).toHaveCount(0);
  await expect(page.getByTestId("home-screen")).toBeVisible();
});
