import { readFileSync } from "node:fs";
import type { Puzzle } from "../src/game/types.ts";
import { expect, test } from "./fixture.ts";
import { openPuzzle, placeSolution } from "./helpers.ts";

const puzzles = JSON.parse(readFileSync(new URL("../src/data/puzzles-normal.json", import.meta.url), "utf8")) as Puzzle[];
const first = puzzles.find((puzzle) => puzzle.id === "normal-1");
if (!first) throw new Error("normal-1 is missing");

const viewports = [
  { width: 412, height: 915, label: "Pixel 7" },
  { width: 360, height: 640, label: "360x640" },
];

for (const viewport of viewports) {
  test(`クリア直後の次へはスクロールせず押せる ${viewport.label}`, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();
    await page.addInitScript(() => {
      localStorage.setItem("nyandoku-notes-seen", "2026-12-06-teaching-hint");
      localStorage.setItem("nyandoku-techniques-seen", JSON.stringify(["lock", "attack", "count-2", "count-n"]));
      localStorage.setItem("nyandoku-rules-seen", "1");
    });
    await openPuzzle(page, first);
    await placeSolution(page, first);
    const next = page.getByTestId("next-level");
    await expect(next).toBeVisible();
    await expect(next).toBeInViewport();
    await next.click();
    await expect(page.getByRole("heading", { name: "レベル 2", exact: true })).toBeVisible();
    await expect(page.getByTestId("board")).toBeInViewport();
    expect(await page.evaluate(() => window.scrollY)).toBeLessThan(8);
    await context.close();
  });
}
