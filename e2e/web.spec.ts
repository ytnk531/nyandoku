import { expect, test } from "./fixture.ts";
import { skipIntros } from "./seen.ts";
import { saveWith } from "./helpers.ts";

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
  // A first visit: no "what's new" notes about older versions after the rule guide.
  await expect(page.getByTestId("notes-close")).toHaveCount(0);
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

test("ハイコントラスト（強制カラー）でも、ボタンの縁と選んだ章、ルールの図が見える", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await skipIntros(page);
  await page.goto("/#/levels/intro");
  const width = (testId: string) => page.getByTestId(testId).evaluate((element) => getComputedStyle(element).borderTopWidth);
  expect(await width("chapter-attack")).toBe("1px");
  expect(await width("chapter-intro")).toBe("3px");
  await page.getByTestId("level-normal-1").click();
  // The rule pictures keep their colors instead of turning into blank squares.
  const picture = page.getByTestId("rule-strip").locator("[aria-hidden='true']").first();
  expect(await picture.evaluate((element) => getComputedStyle(element).forcedColorAdjust)).toBe("none");
});

test("データを残すお願い（Firefox では確認が出る）は、最初の1面をクリアするまでしない", async ({ page }) => {
  await page.addInitScript(() => {
    const calls = { persist: 0 };
    (window as unknown as { persistCalls: typeof calls }).persistCalls = calls;
    Object.defineProperty(navigator, "storage", {
      configurable: true,
      value: { persisted: async () => false, persist: async () => ((calls.persist += 1), false), estimate: async () => ({}) },
    });
  });
  await skipIntros(page);
  await page.goto("/");
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as unknown as { persistCalls: { persist: number } }).persistCalls.persist)).toBe(0);
  await page.goto(`/?t=1#/`);
  await page.evaluate((save) => localStorage.setItem("nyandoku-save-v3", save), saveWith(["normal-1"]));
  await page.reload();
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as { persistCalls: { persist: number } }).persistCalls.persist)).toBe(1);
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

test("アプリのコードが届くまで、真っ白ではなくねこと名前を出し、届いたら差しかえる", async ({ page }) => {
  await skipIntros(page);
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/assets\/index-[^/]+\.js$/, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("/#/", { waitUntil: "commit" });
  await expect(page.getByTestId("boot-splash")).toBeVisible();
  await expect(page.getByTestId("boot-splash")).toContainText("にゃんどく");
  release();
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await expect(page.getByTestId("boot-splash")).toHaveCount(0);
});

test("ボタンを長押ししても文字の選択が始まらない", async ({ page }) => {
  await skipIntros(page);
  await page.goto("/#/");
  const button = page.getByTestId("continue");
  await expect(button).toBeVisible();
  expect(await button.evaluate((element) => getComputedStyle(element).userSelect)).toBe("none");
  // Text outside buttons stays selectable.
  expect(await page.locator("main h1").evaluate((element) => getComputedStyle(element).userSelect)).not.toBe("none");
});

test("ホーム画面のアプリの色（バーと起動画面）がページの地の色と同じ", async ({ page }) => {
  await skipIntros(page);
  await page.goto("/#/");
  const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const toRgb = (hex: string) => `rgb(${[1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(", ")})`;
  expect(toRgb((await page.locator('meta[name="theme-color"]').getAttribute("content")) ?? "")).toBe(background);
  const manifest = (await (await page.request.get("/manifest.webmanifest")).json()) as { theme_color: string; background_color: string };
  expect(toRgb(manifest.theme_color)).toBe(background);
  expect(toRgb(manifest.background_color)).toBe(background);
});

test.describe("タッチの画面", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test("文字を入れる欄は 16px 以上（iOS が入力のたびに画面を拡大しない）", async ({ page }) => {
    await skipIntros(page);
    await page.goto("/#/");
    await page.getByTestId("settings").click();
    await page.getByTestId("save-import-open").click();
    const size = await page.getByTestId("save-import-text").evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
    expect(size).toBeGreaterThanOrEqual(16);
  });
});

test("途中で切れたリンク（壊れた %-エスケープ）で開いても、落ちずにホームへ行く", async ({ page }) => {
  await skipIntros(page);
  await page.goto("/#/play/%E0%A4%A");
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await expect(page.getByTestId("crash-screen")).toHaveCount(0);
});
