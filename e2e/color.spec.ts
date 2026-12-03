import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import type { Puzzle } from "../src/game/types.ts";
import { expect, test } from "./fixture.ts";
import { openPuzzle } from "./helpers.ts";

const normal = JSON.parse(readFileSync(new URL("../src/data/puzzles-normal.json", import.meta.url), "utf8")) as Puzzle[];
const ultra = JSON.parse(readFileSync(new URL("../src/data/puzzles-ultra.json", import.meta.url), "utf8")) as Puzzle[];
const level1 = normal.find((puzzle) => puzzle.id === "normal-1");
const level12 = ultra.find((puzzle) => puzzle.id === "ultra-12");

test("通常レベル1は先頭の色だけを使う", async ({ page }) => {
  if (!level1) throw new Error("normal-1 is missing");
  await openPuzzle(page, level1);
  const colors = await distinctColors(page);
  expect(colors).toHaveLength(level1.size);
  await showMarkCatAndHint(page);
  await page.screenshot({ path: "docs/screenshots/normal-1.png", fullPage: true });
});

test("超難問レベル12は11色がすべて違う", async ({ page }) => {
  if (!level12) throw new Error("ultra-12 is missing");
  await openPuzzle(page, level12);
  const colors = await distinctColors(page);
  expect(colors).toHaveLength(level12.size);
  await showMarkCatAndHint(page);
  await page.screenshot({ path: "docs/screenshots/ultra-12.png", fullPage: true });
});

async function distinctColors(page: Page): Promise<string[]> {
  return page.locator("[data-color]").evaluateAll((nodes) => [
    ...new Set(nodes.map((node) => node.getAttribute("data-color")).filter((color): color is string => Boolean(color))),
  ]);
}

async function showMarkCatAndHint(page: Page) {
  const empty = page.locator("[data-cell='true'][data-state='empty']");
  const mark = empty.first();
  const markId = await mark.getAttribute("data-testid");
  if (!markId) throw new Error("no empty cell");
  await page.getByTestId(markId).click();
  await expect(page.getByTestId(markId)).toHaveAttribute("data-state", "mark");
  const catId = await page.locator("[data-cell='true'][data-state='empty']").nth(2).getAttribute("data-testid");
  if (!catId) throw new Error("no cell for a cat");
  const cat = page.getByTestId(catId);
  await cat.click();
  await cat.click();
  await expect(cat).toHaveAttribute("data-state", "cat");
  await page.getByTestId("hint").click();
  await expect(page.locator("[data-hint='true']")).toHaveCount(1);
}
