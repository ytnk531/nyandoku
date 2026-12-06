import { expect, test } from "./fixture.ts";
import { stepOf, touchTap } from "./helpers.ts";

test("ホームから2タップで別の章の問題が開き、360×640でも44px以上", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 360, height: 640 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await page.addInitScript(() => {
    localStorage.setItem("nyandoku-rules-seen", "1");
    localStorage.setItem("nyandoku-notes-seen", "2026-12-06-color-shapes");
    localStorage.setItem("nyandoku-techniques-seen", JSON.stringify(["lock", "attack", "count-2", "count-n"]));
  });
  await page.goto("/");
  await page.getByTestId("continue").click();
  await expect(page.getByTestId("board")).toBeVisible();
  const empty = page.locator("[data-cell='true'][data-state='empty']").first();
  const cellId = await empty.getAttribute("data-testid");
  if (!cellId) throw new Error("no empty cell");
  await touchTap(page, cellId, 1);
  await expect(page.getByTestId(cellId)).toHaveAttribute("data-state", "mark");
  await page.getByTestId("back").click();

  const intro = page.getByTestId("home-chapter-intro");
  await expect(page.getByTestId("chapter-progress-intro")).toHaveText("0/10");
  const introBox = await intro.boundingBox();
  expect(introBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  await intro.click();
  for (const chapter of ["intro", "attack", "pair", "group"]) {
    const tabBox = await page.getByTestId(`chapter-${chapter}`).boundingBox();
    expect(tabBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
  const levelBox = await page.getByTestId("level-hard-1").boundingBox();
  expect(levelBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  expect(levelBox?.width ?? 0).toBeGreaterThanOrEqual(44);
  await page.getByTestId("level-hard-1").click();
  await expect(page.getByRole("heading", { name: `レベル ${stepOf("hard-1")}`, exact: true })).toBeVisible();
  await expect(page.getByTestId("difficulty-label")).toHaveText("入門");

  // Back to the list, over to another chapter and back: the mark made earlier is still on the board.
  await page.getByTestId("back").click();
  await page.getByTestId("chapter-group").click();
  await expect(page.getByRole("heading", { name: "第4章 3色以上の数え上げ" })).toBeVisible();
  await page.getByTestId("chapter-intro").click();
  await page.getByTestId("level-normal-1").click();
  await expect(page.getByRole("heading", { name: "レベル 1", exact: true })).toBeVisible();
  await expect(page.getByTestId(cellId)).toHaveAttribute("data-state", "mark");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
  await context.close();
});
