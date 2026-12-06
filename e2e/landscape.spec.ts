import { expect, test } from "./fixture.ts";
import { LADDER, saveWith } from "./helpers.ts";
import { skipIntros } from "./seen.ts";

test.use({ viewport: { width: 844, height: 390 } });

// A phone on its side: the board, the lives and the play buttons all fit without scrolling.
for (const [name, index] of [["最初の問題", 0], ["11×11の盤", 9]] as const) {
  test(`横向きのスマホで、${name}の盤と残り・ボタンがスクロールせずに全部見える`, async ({ page }) => {
    await skipIntros(page);
    await page.addInitScript((payload) => localStorage.setItem("nyandoku-save-v3", payload), saveWith(LADDER.slice(0, 10)));
    await page.goto(`/#/play/${LADDER[index]}`);
    await expect(page.getByTestId("board")).toBeVisible();
    await page.waitForTimeout(300);
    for (const id of ["board", "lives", "undo", "hint", "reset"]) {
      const box = (await page.getByTestId(id).boundingBox())!;
      expect(box.y, `${id} の上端`).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height, `${id} の下端`).toBeLessThanOrEqual(390);
      expect(box.x + box.width, `${id} の右端`).toBeLessThanOrEqual(844);
    }
    const board = (await page.getByTestId("board").boundingBox())!;
    const tools = (await page.getByTestId("play-tools").boundingBox())!;
    expect(board.x + board.width).toBeLessThanOrEqual(tools.x);
    expect(await page.evaluate(() => document.scrollingElement!.scrollHeight)).toBeLessThanOrEqual(390);
  });
}

test("横向きのスマホでは、ヒントの札が出ても右の列の残りは隠れない", async ({ page }) => {
  await skipIntros(page);
  await page.goto(`/#/play/${LADDER[0]}`);
  await expect(page.getByTestId("board")).toBeVisible();
  await page.getByTestId("hint").click();
  await expect(page.getByTestId("hint-card")).toBeVisible();
  await expect(page.getByTestId("lives")).toHaveCSS("opacity", "1");
});
