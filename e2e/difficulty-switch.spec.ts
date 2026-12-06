import { expect, test } from "./fixture.ts";
import { touchTap } from "./helpers.ts";

test("ホームから2タップで別難易度の問題が開き、360×640でも44px以上", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 360, height: 640 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await page.addInitScript(() => {
    localStorage.setItem("nyandoku-rules-seen", "1");
    localStorage.setItem("nyandoku-notes-seen", "2026-12-06-given-marks");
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

  const hard = page.getByTestId("home-difficulty-hard");
  await expect(page.getByTestId("difficulty-progress-hard")).toHaveText("0/50");
  const hardBox = await hard.boundingBox();
  expect(hardBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  await hard.click();
  const modeBox = await page.getByTestId("mode-ultra").boundingBox();
  expect(modeBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  const levelBox = await page.getByTestId("level-hard-1").boundingBox();
  expect(levelBox?.height ?? 0).toBeGreaterThanOrEqual(44);
  expect(levelBox?.width ?? 0).toBeGreaterThanOrEqual(44);
  await page.getByTestId("level-hard-1").click();
  await expect(page.getByRole("heading", { name: "ハード レベル 1" })).toBeVisible();
  await expect(page.getByTestId("difficulty-label")).toHaveText("ハード");

  // Back to the list, over to normal: the mark made earlier is still on the board.
  await page.getByTestId("back").click();
  await page.getByTestId("mode-normal").click();
  await page.getByTestId("level-normal-1").click();
  await expect(page.getByRole("heading", { name: "レベル 1", exact: true })).toBeVisible();
  await expect(page.getByTestId(cellId)).toHaveAttribute("data-state", "mark");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
  await context.close();
});
