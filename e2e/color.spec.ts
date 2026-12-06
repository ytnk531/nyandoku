import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import type { Puzzle } from "../src/game/types.ts";
import { expect, test } from "./fixture.ts";
import { givenMarksOff, openPuzzle, touchTap } from "./helpers.ts";
import { docShot } from "./shots.ts";

const normal = JSON.parse(readFileSync(new URL("../src/data/puzzles-normal.json", import.meta.url), "utf8")) as Puzzle[];
const ultra = JSON.parse(readFileSync(new URL("../src/data/puzzles-ultra.json", import.meta.url), "utf8")) as Puzzle[];
const level1 = normal.find((puzzle) => puzzle.id === "normal-1");
const level12 = ultra.find((puzzle) => puzzle.id === "ultra-12");

test("通常レベル1は先頭の色だけを使う", async ({ page }) => {
  if (!level1) throw new Error("normal-1 is missing");
  await openPuzzle(page, level1);
  const colors = await distinctColors(page);
  expect(colors).toHaveLength(level1.size);
  await showMarkCatAndHint(page, level1);
  await page.screenshot({ path: docShot("normal-1.png"), fullPage: true });
});

test("超難問レベル12は11色がすべて違う", async ({ page }) => {
  if (!level12) throw new Error("ultra-12 is missing");
  await openPuzzle(page, level12);
  const colors = await distinctColors(page);
  expect(colors).toHaveLength(level12.size);
  await showMarkCatAndHint(page, level12);
  await page.screenshot({ path: docShot("ultra-12.png"), fullPage: true });
});

async function distinctColors(page: Page): Promise<string[]> {
  return page.locator("[data-color]").evaluateAll((nodes) => [
    ...new Set(nodes.map((node) => node.getAttribute("data-color")).filter((color): color is string => Boolean(color))),
  ]);
}

async function showMarkCatAndHint(page: Page, puzzle: Puzzle) {
  await givenMarksOff(page);
  const markId = wrongCell(puzzle);
  await page.getByTestId(markId).click();
  await expect(page.getByTestId(markId)).toHaveAttribute("data-state", "mark");
  const catId = solutionCell(puzzle);
  await touchTap(page, catId, 2);
  await expect(page.getByTestId(catId)).toHaveAttribute("data-state", "cat");
  await page.getByTestId("hint").click();
  await expect(page.getByTestId("hint-card")).toHaveAttribute("data-hint-step", "1");
  await expect(page.locator("[data-hint='true']")).toHaveCount(0);
  expect(await page.locator("[data-hint-focus='true']").count()).toBeGreaterThan(0);
  await page.getByTestId("hint").click();
  await expect(page.getByTestId("hint-card")).toHaveAttribute("data-hint-step", "2");
  expect(await page.locator("[data-hint='true']").count()).toBeGreaterThan(0);
}

function wrongCell(puzzle: Puzzle): string {
  for (let index = 0; index < puzzle.regions.length; index += 1) {
    if (puzzle.givens.includes(index)) continue;
    const row = Math.floor(index / puzzle.size);
    const col = index % puzzle.size;
    if (puzzle.solution[row] === col) continue;
    return `cell-${row}-${col}`;
  }
  throw new Error("no wrong cell");
}

function solutionCell(puzzle: Puzzle): string {
  for (let row = 0; row < puzzle.size; row += 1) {
    const col = puzzle.solution[row]!;
    const index = row * puzzle.size + col;
    if (puzzle.givens.includes(index)) continue;
    return `cell-${row}-${col}`;
  }
  throw new Error("no solution cell");
}
