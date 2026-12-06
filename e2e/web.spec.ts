import { expect, test } from "./fixture.ts";
import { skipIntros } from "./seen.ts";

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
  // The player hears that progress stays in this tab, and where to write it out.
  await expect(page.getByTestId("save-trouble")).toContainText("保存できません");
  await page.getByTestId("continue").click();
  await expect(page.getByRole("button", { name: /^1行目、1列目/ })).toBeVisible();
});

test("保存できるブラウザでは保存の注意を出さない", async ({ page }) => {
  await skipIntros(page);
  await page.goto("/");
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await expect(page.getByTestId("save-trouble")).toHaveCount(0);
});

test("本番のビルドに共有用のタグと CSP が入る", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute("content", /script-src 'self' https:\/\/static\.cloudflareinsights\.com/);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", "にゃんどく");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://nyandoku.deed.page/");
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
});

test("ブラウザの自動ダークテーマで盤の色が塗り替えられないよう、明るい配色だけと伝える", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute("content", "only light");
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe("light only");
});

test.describe("Safari では", () => {
  test.use({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" });

  test("7日ほど開かないとデータが消えうることを、設定の書き出しの横で伝える", async ({ page }) => {
    await skipIntros(page);
    await page.goto("/");
    await page.getByTestId("settings").click();
    await expect(page.getByTestId("save-risk")).toContainText("ホーム画面に追加");
  });
});

test("設定の下に、どの版か（ビルドしたコミット）が出る", async ({ page }) => {
  await skipIntros(page);
  await page.goto("/");
  await page.getByTestId("settings").click();
  await expect(page.getByTestId("app-version")).toHaveText(/^版 [0-9a-f]{7}$/);
});

test("Android の Chrome では Safari 向けの注意を出さない", async ({ page }) => {
  await skipIntros(page);
  await page.goto("/");
  await page.getByTestId("settings").click();
  await expect(page.getByTestId("save-export")).toBeVisible();
  await expect(page.getByTestId("save-risk")).toHaveCount(0);
});

test("ブラウザがインストールを勧められるときは、設定から「ホーム画面に追加」できる", async ({ page }) => {
  await skipIntros(page);
  await page.goto("/");
  await page.getByTestId("settings").click();
  await expect(page.getByTestId("save-export")).toBeVisible();
  await expect(page.getByTestId("install-app")).toHaveCount(0);
  await page.evaluate(() => {
    const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
      prompt: async () => {
        (window as unknown as { prompted: boolean }).prompted = true;
      },
    });
    window.dispatchEvent(event);
  });
  await page.getByTestId("install-app").click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { prompted?: boolean }).prompted)).toBe(true);
  // Each offer can prompt once.
  await expect(page.getByTestId("install-app")).toHaveCount(0);
});
