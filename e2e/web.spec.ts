import { expect, test } from "./fixture.ts";

test("サイトのデータを拒否するブラウザでも遊び始められる", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new DOMException("The operation is insecure.", "SecurityError");
      },
    });
  });
  await page.goto("/");
  await expect(page.getByTestId("crash-screen")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "スキップ" }).click();
  // Nothing is remembered, so the "what's new" note follows the rule guide.
  await page.getByTestId("notes-close").click();
  await page.getByTestId("continue").click();
  await expect(page.getByRole("button", { name: /^1行目、1列目/ })).toBeVisible();
});

test("本番のビルドに共有用のタグと CSP が入る", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute("content", /script-src 'self' https:\/\/static\.cloudflareinsights\.com/);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", "にゃんどく");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://nyandoku.deed.page/");
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
});
