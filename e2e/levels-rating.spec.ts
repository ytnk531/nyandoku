import { expect, test } from "./fixture.ts";
import { hashOf, LADDER, saveWith } from "./helpers.ts";
import { skipIntros } from "./seen.ts";

test("レベル一覧で評価を直すとき、どのレベルかが見え、とじると印に戻る", async ({ page }) => {
  await skipIntros(page);
  const id = LADDER[0]!;
  const ratings = { [hashOf(id)]: { rating: "bad", reasons: [], text: "", at: "2026-12-06T00:00:00.000Z" } };
  await page.addInitScript((payload) => localStorage.setItem("nyandoku-save-v3", payload), saveWith([id], { ratings }));
  await page.goto("/#/levels/intro");
  const mark = page.getByTestId(`rating-mark-${id}`);
  await expect(mark).toHaveText("BAD");
  await expect(mark).toHaveAccessibleName("レベル1の評価「BAD」を変える");
  await mark.click();
  await expect(page.getByTestId("level-rating")).toContainText("レベル1の評価を直す");
  await page.getByTestId("rate-good").click();
  await expect(mark).toHaveText("GOOD");
  await page.getByTestId("level-rating-close").click();
  await expect(page.getByTestId("level-rating")).toHaveCount(0);
  await expect(mark).toBeFocused();
  // Escape closes it as well.
  await mark.click();
  await expect(page.getByTestId("level-rating")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("level-rating")).toHaveCount(0);
  await expect(mark).toBeFocused();
});
