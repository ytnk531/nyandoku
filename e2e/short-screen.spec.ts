import { expect, test } from "./fixture.ts";
import { skipIntros } from "./seen.ts";

// A laptop browser window is often wider than tall. The board must not push 戻す・ヒント off the screen.
for (const viewport of [
  { width: 1366, height: 650 },
  { width: 1280, height: 720 },
]) {
  test(`背の低い画面でも、盤面と戻す・ヒントが画面に収まる ${viewport.width}×${viewport.height}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    await skipIntros(page);
    await page.goto("/#/play/normal-1");
    await expect(page.getByTestId("board")).toBeVisible();
    const board = (await page.getByTestId("board").boundingBox())!;
    const hint = (await page.getByTestId("hint").boundingBox())!;
    expect(board.y + board.height).toBeLessThanOrEqual(viewport.height);
    expect(hint.y + hint.height).toBeLessThanOrEqual(viewport.height);
    // Still a comfortable board, centered.
    expect(board.width).toBeGreaterThanOrEqual(300);
    expect(Math.abs(board.x + board.width / 2 - viewport.width / 2)).toBeLessThan(4);
    await context.close();
  });
}

test("スマホの縦画面では、盤面は今までどおり横幅いっぱい", async ({ page }) => {
  await skipIntros(page);
  await page.goto("/#/play/normal-1");
  const board = (await page.getByTestId("board").boundingBox())!;
  const width = page.viewportSize()!.width;
  expect(board.width).toBeGreaterThan(width - 40);
});
