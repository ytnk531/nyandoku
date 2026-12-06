import { expect, test } from "./fixture.ts";
import { LADDER, saveWith } from "./helpers.ts";
import { skipIntros } from "./seen.ts";

test("端末のセーブが壊れていたら、IndexedDB の写しから進み具合を戻す", async ({ page }) => {
  await skipIntros(page);
  await page.addInitScript((payload) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("nyandoku-save-v3", payload);
  }, saveWith(LADDER.slice(0, 5)));
  await page.goto("/#/");
  await expect(page.getByTestId("chapter-progress-intro")).toContainText("5");
  // Let the mirror write land, then break the stored save the way a bad write would.
  await page.waitForTimeout(500);
  await page.evaluate(() => localStorage.setItem("nyandoku-save-v3", '{"schemaVersion":4,"progress":'));
  await page.reload();
  await expect(page.getByTestId("chapter-progress-intro")).toContainText("5");
  // The broken text is parked, not deleted.
  const parked = await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("nyandoku-save-v3-corrupt-")).length);
  expect(parked).toBe(1);
  // And it stays restored after another reload.
  await page.reload();
  await expect(page.getByTestId("chapter-progress-intro")).toContainText("5");
});
