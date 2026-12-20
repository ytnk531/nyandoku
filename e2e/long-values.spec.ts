import { expect, test } from "./fixture.ts";
import { LADDER, saveWith } from "./helpers.ts";
import { layoutProblems } from "./layout-probe.ts";
import { lengthenNumbers } from "./long-values.ts";
import { skipIntros } from "./seen.ts";

/**
 * The checks behind "every number made longer" in layout-sweep.spec.ts, on a page made for them:
 * if lengthenNumbers stopped lengthening, or the probe stopped seeing text spill out of its box,
 * the sweep would pass without looking.
 */
test("数字を長くすると、枠からはみ出す数字が見つかる", async ({ page }) => {
  await page.setContent(`
    <div style="font: 700 16px sans-serif">
      <span id="pill" style="display:inline-block; width:48px; background:#fee; white-space:nowrap">120pt</span>
      <span data-digits="2">3/6</span>
      <span data-digits="shipped">レベル 12</span>
      <span>1:05</span>
    </div>`);
  expect(await layoutProblems(page)).toEqual([]);
  expect(await lengthenNumbers(page)).toBe(3);
  // Calling it again starts from the app's text, not from the long one.
  expect(await lengthenNumbers(page)).toBe(0);
  await expect(page.locator("#pill")).toHaveText("88888pt");
  await expect(page.getByText("88/88")).toBeVisible();
  await expect(page.getByText("レベル 12")).toBeVisible();
  // The seconds never grow past two digits.
  await expect(page.getByText("88888:88")).toBeVisible();
  const problems = await layoutProblems(page);
  expect(problems.join("\n")).toContain("88888pt");
  expect(problems.join("\n")).toContain("の枠から右にはみ出している");
});

test("アプリが書き直した数字は、もう一度長くできる", async ({ page }) => {
  await page.setContent(`<p id="n">7</p>`);
  await lengthenNumbers(page);
  await expect(page.locator("#n")).toHaveText("88888");
  await page.evaluate(() => (document.querySelector("#n")!.firstChild!.textContent = "12"));
  expect(await lengthenNumbers(page)).toBe(1);
  await expect(page.locator("#n")).toHaveText("88888");
});

/**
 * The real case behind the check: the full ladder pays about 54,000 points, and the ねこ部屋 tile on
 * home ran its paw and 5 digits past its edge on a 360px phone.
 */
test("ホームのねこ部屋に5桁のポイントが収まる", async ({ page }) => {
  await skipIntros(page);
  await page.addInitScript((payload) => localStorage.setItem("nyandoku-save-v3", payload), saveWith(LADDER.slice(0, 1), { wallet: { points: 54_321, earnedLog: [] } }));
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 360, height: 640 },
    { width: 412, height: 915 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/#/");
    await expect(page.getByTestId("paw-points")).toHaveText("54321");
    expect(await layoutProblems(page), `${viewport.width}×${viewport.height}`).toEqual([]);
  }
});
