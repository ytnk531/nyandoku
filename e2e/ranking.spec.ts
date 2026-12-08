import type { Page } from "@playwright/test";
import { expect, test } from "./fixture.ts";
import { LADDER, saveWith } from "./helpers.ts";
import { skipIntros } from "./seen.ts";

// e2e builds keep the ranking in localStorage (src/sync/fake.ts).
const RANKING = "nyandoku-fake-ranking";
const others = { rival: { cat: "kuro", tag: 7, points: 100_000, clears: 9, at: 0 }, small: { cat: "mike", tag: 12, points: 1, clears: 1, at: 0 } };
const stored = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}") as Record<string, { points: number; cat: string }>, RANKING);

async function open(page: Page, save: string) {
  await skipIntros(page);
  await page.addInitScript(
    ([payload, ranking, key]) => {
      if (sessionStorage.getItem("seeded")) return;
      localStorage.setItem("nyandoku-save-v3", payload!);
      localStorage.setItem(key!, ranking!);
      sessionStorage.setItem("seeded", "1");
    },
    [save, JSON.stringify(others), RANKING],
  );
  await page.goto("/");
  await page.getByTestId("ranking").click();
  await expect(page.getByTestId("ranking-screen")).toBeVisible();
}

test("ランキングに参加すると、ねこの名前とあつめたポイントで載る", async ({ page }) => {
  await open(page, saveWith(LADDER.slice(0, 3), { wallet: { points: 500, earnedLog: [] } }));
  await expect(page.getByTestId("ranking-row")).toHaveCount(2);
  await expect(page.getByTestId("ranking-name").first()).toHaveText("黒猫7");

  await page.getByTestId("ranking-join").click();
  await expect(page.getByTestId("ranking-row")).toHaveCount(3);
  const mine = page.locator('[data-testid="ranking-row"][data-mine="true"]');
  await expect(mine.getByTestId("ranking-name")).toHaveText(/^はちわれ\d{1,3}$/);
  await expect(mine.getByTestId("ranking-rank")).toHaveText("2位");
  await expect(page.getByTestId("ranking-me")).toContainText("3問クリア");
  const me = (await stored(page))["fake-anon"]!;
  expect(me.points).toBe(500);

  // Still joined after a reload; leaving takes the entry off.
  await page.reload();
  await expect(page.locator('[data-testid="ranking-row"][data-mine="true"]')).toHaveCount(1);
  await page.getByTestId("ranking-leave").click();
  await expect(page.getByTestId("ranking-join")).toBeVisible();
  await expect(page.getByTestId("ranking-row")).toHaveCount(2);
  expect(Object.keys(await stored(page))).toEqual(["rival", "small"]);
});

test("ランキングが読めないときは、読み込み直せる", async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("down")) localStorage.setItem("nyandoku-fake-ranking-down", "1");
  });
  await open(page, saveWith([]));
  await expect(page.getByTestId("ranking-failed")).toBeVisible();
  await page.evaluate(() => {
    sessionStorage.setItem("down", "1");
    localStorage.removeItem("nyandoku-fake-ranking-down");
  });
  await page.getByRole("button", { name: "読み込み直す" }).click();
  await expect(page.getByTestId("ranking-row")).toHaveCount(2);
});

test("ねこ部屋でねこを変えると、ランキングの名前も変わる", async ({ page }) => {
  await open(page, saveWith(LADDER.slice(0, 3), { wallet: { points: 500, earnedLog: [] } }));
  await page.getByTestId("ranking-join").click();
  await expect(page.locator('[data-testid="ranking-row"][data-mine="true"]')).toHaveCount(1);
  // The next send happens a while after the game writes; leaving the page sends at once.
  await page.evaluate(() => {
    const save = JSON.parse(localStorage.getItem("nyandoku-save-v3")!);
    save.avatars.owned.push("kuro");
    save.avatars.selected = "kuro";
    localStorage.setItem("nyandoku-save-v3", JSON.stringify(save));
  });
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(async () => (await stored(page))["fake-anon"]?.cat).toBe("kuro");
});
