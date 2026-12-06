import { readFileSync } from "node:fs";
import { expect, test } from "./fixture.ts";
import { givenMarksOff } from "./helpers.ts";

test("records taps on the device and exports them from settings", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("nyandoku-rules-seen", "1"));
  await page.goto("/#/play/normal-1");
  await expect(page.getByTestId("board")).toBeVisible();
  await givenMarksOff(page);
  const cell = page.getByTestId("cell-0-0");
  const target = (await cell.getAttribute("data-state")) === "given" ? page.getByTestId("cell-0-1") : cell;
  await target.click();
  await expect(target).toHaveAttribute("data-state", "mark");
  await page.getByTestId("hint").click();
  await page.getByTestId("undo").click();

  await page.getByRole("button", { name: "設定" }).click();
  await expect(page.getByTestId("playlog-note")).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("playlog-download").click()]);
  expect(download.suggestedFilename()).toMatch(/^nyandoku-playlog-\d{4}-\d{2}-\d{2}\.json$/);
  const file = JSON.parse(readFileSync((await download.path())!, "utf8"));
  expect(file.app).toBe("nyandoku-playlog");
  const codes = file.attempts.at(-1).events.map((event: unknown[]) => event[1]);
  expect(codes).toEqual(expect.arrayContaining(["o", "x", "h", "u"]));
  await expect(page.getByTestId("playlog-message")).toContainText("回分の記録を保存しました。");
});
