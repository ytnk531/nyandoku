import { expect, test } from "./fixture.ts";
import { skipIntros } from "./seen.ts";

// The home-screen app and a browser tab (or two tabs) can have the same puzzle open.
// A tab left behind must not write its old board over moves made in the other one.

const PUZZLE = "normal-1";

async function emptyCells(page: import("@playwright/test").Page, count: number): Promise<string[]> {
  const ids = await page.locator("[data-cell='true'][data-state='empty']").evaluateAll((cells) => cells.map((cell) => cell.getAttribute("data-testid") ?? ""));
  return ids.slice(0, count);
}

test("同じ問題を2つのタブで開いても、後ろのタブが新しい手を古い盤面で上書きしない", async ({ page, context }) => {
  test.setTimeout(60_000);
  await skipIntros(page);
  await page.goto(`/#/play/${PUZZLE}`);
  await expect(page.getByTestId("board")).toBeVisible();
  const [first, second] = await emptyCells(page, 2);
  // A move starts the timer, so this tab saves itself every few seconds from now on.
  await page.getByTestId(first!).click();
  await expect(page.getByTestId(first!)).toHaveAttribute("data-state", "mark");

  // The first tab goes to the background, as when the player switches from the home-screen app
  // to the browser. (Headless pages all report themselves visible and focused.)
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.hasFocus = () => false;
    document.dispatchEvent(new Event("visibilitychange"));
  });

  const other = await context.newPage();
  await skipIntros(other);
  await other.goto(`/#/play/${PUZZLE}`);
  await expect(other.getByTestId(first!)).toHaveAttribute("data-state", "mark");
  await other.getByTestId(second!).click();
  await expect(other.getByTestId(second!)).toHaveAttribute("data-state", "mark");

  // The first tab takes over the move made in the other one.
  await expect(page.getByTestId(second!)).toHaveAttribute("data-state", "mark");

  // Past the first tab's periodic save and its own pagehide save, the other tab still opens with both moves.
  await page.waitForTimeout(6000);
  await page.close({ runBeforeUnload: true });
  await other.reload();
  await expect(other.getByTestId("board")).toBeVisible();
  await expect(other.getByTestId(first!)).toHaveAttribute("data-state", "mark");
  await expect(other.getByTestId(second!)).toHaveAttribute("data-state", "mark");
});
