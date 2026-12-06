import { expect, test } from "@playwright/test";
import { LADDER, saveWith } from "./helpers.ts";
import { axeOf } from "./axe.ts";
import { skipIntros } from "./seen.ts";

// These tests break rendering on purpose, so they use the plain test (not ./fixture.ts,
// which fails on any page error).

test("ある画面が表示できなくても、ホームから開き直せて、セーブデータをそのまま保存できる", async ({ page }) => {
  await skipIntros(page);
  const save = saveWith(LADDER.slice(0, 3));
  await page.addInitScript((payload) => {
    if (!sessionStorage.getItem("seeded")) {
      localStorage.setItem("nyandoku-save-v3", payload);
      sessionStorage.setItem("seeded", "1");
    }
    // Stand in for a bug on the play screen only: rendering it throws.
    const real = window.matchMedia.bind(window);
    window.matchMedia = (query: string) => {
      if (location.hash.startsWith("#/play/")) throw new Error("broken play screen");
      return real(query);
    };
  }, save);
  await page.goto(`/#/play/${LADDER[0]}`);
  await expect(page.getByTestId("crash-screen")).toBeVisible();
  // Which build broke, for a report: the commit this build was made from.
  await expect(page.getByTestId("crash-version")).toHaveText(/^版 [0-9a-f]{7}$/);
  const report = await axeOf(page);
  expect(report, report.join("\n")).toEqual([]);

  const download = page.waitForEvent("download");
  await page.getByTestId("crash-save").click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("nyandoku-save.json");
  const body = await (await file.createReadStream()).toArray();
  expect(JSON.parse(Buffer.concat(body).toString("utf8")).progress.cleared).toEqual(JSON.parse(save).progress.cleared);

  await page.getByTestId("crash-home").click();
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await expect(page.getByTestId("crash-screen")).toHaveCount(0);
});

test.describe("出し直しのあとに古いタブで", () => {
  // The page's own requests only: no service worker answering from its cache.
  test.use({ serviceWorkers: "block" });

  test("プレイ画面のチャンクが消えていても、1度だけ読み込み直して遊べる", async ({ page }) => {
    await skipIntros(page);
    let missing = 1;
    await page.route(/\/assets\/GameScreen-[^/]+\.js$/, async (route) => {
      if (missing > 0) {
        missing -= 1;
        await route.fulfill({ status: 404, body: "gone" });
        return;
      }
      await route.continue();
    });
    let loads = 0;
    page.on("load", () => (loads += 1));
    await page.goto(`/#/play/${LADDER[0]}`);
    await expect(page.getByTestId("board")).toBeVisible();
    expect(loads).toBe(2);
    await expect(page.getByTestId("crash-screen")).toHaveCount(0);
  });
});
