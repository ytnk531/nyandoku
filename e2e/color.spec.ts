import { readFileSync } from "node:fs";
import type { Puzzle } from "../src/game/types.ts";
import { expect, test } from "./fixture.ts";
import { openPuzzle } from "./helpers.ts";

const ultra = JSON.parse(readFileSync(new URL("../src/data/puzzles-ultra.json", import.meta.url), "utf8")) as Puzzle[];
const level12 = ultra.find((puzzle) => puzzle.id === "ultra-12");

test("超難問レベル12は11色がすべて違う", async ({ page }) => {
  if (!level12) throw new Error("ultra-12 is missing");
  await openPuzzle(page, level12);
  const colors = await page.locator("[data-color]").evaluateAll((nodes) => [
    ...new Set(nodes.map((node) => node.getAttribute("data-color"))),
  ]);
  expect(colors.filter(Boolean)).toHaveLength(level12.size);
  await page.screenshot({ path: "docs/screenshots/ultra-12.png", fullPage: true });
});
