import type { Page } from "@playwright/test";
import { expect, test } from "./fixture.ts";
import { LADDER, saveWith } from "./helpers.ts";
import { skipIntros } from "./seen.ts";

// e2e builds list "fake-honoree" as honored (src/game/honors.ts); the fake ranking signs in as
// whatever id nyandoku-fake-ranking-anon holds (src/sync/fake.ts).
const entries = {
  "fake-honoree": { cat: "hachiware", tag: 401, points: 9362, clears: 150, at: 0 },
  rival: { cat: "kuro", tag: 7, points: 2000, clears: 50, at: 0 },
};

async function seed(page: Page, as: string) {
  await skipIntros(page);
  await page.addInitScript(
    ([save, ranking, id]) => {
      if (sessionStorage.getItem("seeded")) return;
      localStorage.setItem("nyandoku-save-v3", save!);
      localStorage.setItem("nyandoku-fake-ranking", ranking!);
      localStorage.setItem("nyandoku-fake-ranking-anon", id!);
      localStorage.setItem("nyandoku-ranking-v1", JSON.stringify({ sent: "" }));
      sessionStorage.setItem("seeded", "1");
    },
    [saveWith(LADDER.slice(0, 3)), JSON.stringify(entries), as],
  );
}

const owned = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("nyandoku-save-v3")!).accessories as { owned: string[]; equipped: Record<string, string> });

test("表彰された人は、次に開いたとき一度だけ贈り物のお知らせが出て、金の王冠を付けられる", async ({ page }) => {
  await seed(page, "fake-honoree");
  await page.goto("/");
  const notice = page.getByTestId("gift-notice");
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("金の王冠");
  await expect(notice).toContainText("初代制覇");
  await page.getByTestId("gift-wear").click();
  await expect(notice).toBeHidden();
  expect(await owned(page)).toMatchObject({ owned: ["gold-crown"], equipped: { head: "gold-crown" } });

  // Not again on the next open.
  await page.reload();
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await page.waitForTimeout(500);
  await expect(notice).toHaveCount(0);

  // The cat room lists it as owned; it has no price.
  await page.getByTestId("cat-room-open").click();
  await page.getByTestId("tab-style").click();
  await expect(page.getByTestId("item-gold-crown")).toHaveAttribute("data-owned", "true");
});

test("ほかの人には贈り物が届かず、ねこ部屋にも金の王冠は並ばない。ランキングのしるしは誰からも見える", async ({ page }) => {
  await seed(page, "rival");
  await page.goto("/");
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.getByTestId("gift-notice")).toHaveCount(0);
  expect((await owned(page)).owned).toEqual([]);

  await page.getByTestId("ranking").click();
  const rows = page.getByTestId("ranking-row");
  await expect(rows).toHaveCount(2);
  await expect(rows.first().getByTestId("ranking-badge")).toHaveText("初代制覇");
  await expect(rows.nth(1).getByTestId("ranking-badge")).toHaveCount(0);
});
