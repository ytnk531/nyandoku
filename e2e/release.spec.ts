import { expect, test } from "./fixture.ts";

test("クリア演出のデモを入門と3色以上の章で再生できる", async ({ page }) => {
  await page.goto("/?demo=clear");
  await expect(page.getByTestId("clear-demo")).toBeVisible();
  await expect(page.getByTestId("clear-celebration")).toBeVisible();
  await expect(page.getByTestId("env-badge")).toHaveCount(0);
  await page.getByTestId("demo-again").click();
  await expect(page.getByTestId("clear-celebration")).toBeVisible();
  await page.getByTestId("demo-ultra").click();
  await expect(page.getByRole("heading", { name: "クリア演出" })).toBeVisible();
  await expect(page.getByTestId("clear-celebration")).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("clear-celebration").click();
  await expect(page.getByTestId("clear-celebration")).toHaveCount(0);
});

test("ぶつかり方の案が並ぶ", async ({ page }) => {
  await page.goto("/?demo=conflict");
  await expect(page.getByTestId("conflict-demo")).toBeVisible();
  await expect(page.getByTestId("conflict-away")).toBeVisible();
  await expect(page.getByTestId("conflict-link")).toBeVisible();
  await expect(page.getByTestId("conflict-hatch")).toBeVisible();
  await expect(page.getByTestId("conflict-note")).toBeVisible();
});

test("表情の見本が並ぶ", async ({ page }) => {
  await page.goto("/?demo=faces");
  await expect(page.getByTestId("face-smile")).toBeVisible();
  await expect(page.getByTestId("face-sleep")).toBeVisible();
  await expect(page.getByTestId("face-worry")).toBeVisible();
  await expect(page.locator("[data-mood='smile']")).toBeVisible();
});

test("新しくなったことを初回だけ出す", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("nyandoku-rules-seen", "1"));
  await page.goto("/#/play/normal-1");
  await expect(page.getByRole("dialog", { name: "ねこの顔と、クリアの祝いが変わりました" })).toBeVisible();
  await page.getByTestId("notes-close").click();
  await page.reload();
  await expect(page.getByTestId("board")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("初めて遊ぶ人には、遊び方のあとに前からの「新しくなったこと」をまとめて出さない", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("dialog", { name: "にゃんどくの遊び方" })).toBeVisible();
  await page.getByRole("button", { name: "スキップ" }).click();
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // Later notes still show: this player has seen everything up to now.
  await page.reload();
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
