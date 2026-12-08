import { expect, test } from "./fixture.ts";
import { LADDER, saveWith } from "./helpers.ts";
import { skipIntros } from "./seen.ts";

const stored = (page: import("@playwright/test").Page) => page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("nyandoku-save-v3") ?? "{}").progress?.cleared ?? {}).length);

test("セーブデータを読み込んで置き換えても、読み込む前のデータに戻せる", async ({ page }) => {
  await skipIntros(page);
  const mine = saveWith(LADDER.slice(0, 7));
  await page.addInitScript((payload) => {
    if (!sessionStorage.getItem("seeded")) {
      localStorage.setItem("nyandoku-save-v3", payload);
      sessionStorage.setItem("seeded", "1");
    }
  }, mine);
  await page.goto("/");
  await expect(page.getByTestId("chapter-progress-intro")).toHaveText("5/5");

  // A wrong file: someone else's, with two clears.
  await page.getByTestId("settings").click();
  await page.getByTestId("save-import-open").click();
  await page.getByTestId("save-import-text").fill(saveWith(LADDER.slice(0, 2)));
  await page.getByTestId("save-import").click();
  await expect(page.getByText("読み込みました。")).toBeVisible();
  expect(await stored(page)).toBe(2);

  await page.getByTestId("save-import-undo").click();
  await expect(page.getByText("読み込む前のデータに戻しました。")).toBeVisible();
  await expect(page.getByTestId("save-import-undo")).toHaveCount(0);
  expect(await stored(page)).toBe(7);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("chapter-progress-intro")).toHaveText("5/5");
});

test("読めないデータを読み込もうとしても、今のデータはそのまま", async ({ page }) => {
  await skipIntros(page);
  await page.addInitScript((payload) => {
    if (!sessionStorage.getItem("seeded")) {
      localStorage.setItem("nyandoku-save-v3", payload);
      sessionStorage.setItem("seeded", "1");
    }
  }, saveWith(LADDER.slice(0, 3)));
  await page.goto("/");
  await page.getByTestId("settings").click();
  await page.getByTestId("save-import-open").click();
  await page.getByTestId("save-import-text").fill("{これはセーブではない");
  await page.getByTestId("save-import").click();
  await expect(page.getByTestId("save-import-undo")).toHaveCount(0);
  expect(await stored(page)).toBe(3);
});

test("読み込めないコードは赤で知らせ、読み上げにも伝え、今のデータはそのまま", async ({ page }) => {
  await skipIntros(page);
  await page.addInitScript((payload) => {
    if (!sessionStorage.getItem("seeded")) {
      localStorage.setItem("nyandoku-save-v3", payload);
      sessionStorage.setItem("seeded", "1");
    }
  }, saveWith(LADDER.slice(0, 3)));
  await page.goto("/");
  await page.getByTestId("settings").click();
  await page.getByTestId("save-import-open").click();
  await page.getByTestId("save-import-text").fill("これはセーブデータではありません");
  await page.getByTestId("save-import").click();
  const message = page.getByRole("status").getByTestId("save-message");
  await expect(message).toHaveText("読み込めませんでした。");
  await expect(message).toHaveAttribute("data-failed", "true");
  await expect(page.getByTestId("save-import-undo")).toHaveCount(0);
  expect(await stored(page)).toBe(3);
});

test("続けて2回読み込んでも、2回戻せば自分のデータに戻る", async ({ page }) => {
  await skipIntros(page);
  await page.addInitScript((payload) => {
    if (!sessionStorage.getItem("seeded")) {
      localStorage.setItem("nyandoku-save-v3", payload);
      sessionStorage.setItem("seeded", "1");
    }
  }, saveWith(LADDER.slice(0, 7)));
  await page.goto("/");
  await page.getByTestId("settings").click();
  for (const count of [2, 4]) {
    await page.getByTestId("save-import-open").click();
    await page.getByTestId("save-import-text").fill(saveWith(LADDER.slice(0, count)));
    await page.getByTestId("save-import").click();
    await expect(page.getByText("読み込みました。")).toBeVisible();
    expect(await stored(page)).toBe(count);
  }
  await page.getByTestId("save-import-undo").click();
  await expect.poll(() => stored(page)).toBe(2);
  await page.getByTestId("save-import-undo").click();
  await expect.poll(() => stored(page)).toBe(7);
  await expect(page.getByTestId("save-import-undo")).toHaveCount(0);
});

test("別の端末のセーブを、いまのデータとまとめて読み込める", async ({ page }) => {
  await skipIntros(page);
  await page.addInitScript((payload) => {
    if (!sessionStorage.getItem("seeded")) {
      localStorage.setItem("nyandoku-save-v3", payload);
      sessionStorage.setItem("seeded", "1");
    }
  }, saveWith(LADDER.slice(0, 4)));
  await page.goto("/");
  await page.getByTestId("settings").click();
  await page.getByTestId("save-import-open").click();
  // The other device cleared levels 3 to 7: levels 3 and 4 overlap.
  await page.getByTestId("save-import-text").fill(saveWith(LADDER.slice(2, 7)));
  await page.getByTestId("save-import-merge").click();
  await expect(page.getByText("このデータとまとめました。")).toBeVisible();
  expect(await stored(page)).toBe(7);

  await page.getByTestId("save-import-undo").click();
  await expect(page.getByText("読み込む前のデータに戻しました。")).toBeVisible();
  expect(await stored(page)).toBe(4);
});
