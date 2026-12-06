import { expect, test } from "@playwright/test";

// These tests break chunk requests on purpose, so they use the plain test (not ./fixture.ts,
// which fails on any 404).

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("nyandoku-rules-seen", "1");
    localStorage.setItem("nyandoku-notes-seen", "2026-12-06-color-shapes");
    localStorage.setItem("nyandoku-techniques-seen", JSON.stringify(["lock", "attack", "count-2", "count-n"]));
  });
});

test("デプロイで古い問題データが消えていても、1回読み込み直して問題を開く", async ({ page }) => {
  let broken = 0;
  await page.context().route(/\/assets\/puzzles-[^/]+\.js$/, async (route) => {
    if (broken === 0) {
      broken += 1;
      await route.fulfill({ status: 404, body: "gone" });
      return;
    }
    await route.continue();
  });
  const loads: string[] = [];
  page.on("load", () => loads.push(page.url()));
  await page.goto("/#/play/normal-1");
  await expect(page.getByTestId("board")).toBeVisible();
  expect(broken).toBe(1);
  expect(loads.length).toBeGreaterThanOrEqual(2);
});

test("問題データがずっと読めないときは、読み込み直しを繰り返さずに案内を出す", async ({ page }) => {
  await page.context().route(/\/assets\/puzzles-[^/]+\.js$/, (route) => route.fulfill({ status: 404, body: "gone" }));
  const loads: string[] = [];
  page.on("load", () => loads.push(page.url()));
  await page.goto("/#/play/normal-1");
  const failed = page.getByTestId("load-failed");
  await expect(failed).toBeVisible();
  await expect(failed).toContainText("問題を読み込めませんでした");
  await page.waitForTimeout(1000);
  expect(loads.length).toBeLessThanOrEqual(2);
  await failed.getByRole("button", { name: "ホームへ" }).click();
  await expect(page.getByTestId("home-screen")).toBeVisible();
});
