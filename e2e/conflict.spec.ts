import { readFileSync } from "node:fs";
import type { Puzzle } from "../src/game/types.ts";
import { expect, test } from "./fixture.ts";
import { touchTap } from "./helpers.ts";

const puzzles = JSON.parse(readFileSync(new URL("../src/data/puzzles-normal.json", import.meta.url), "utf8")) as Puzzle[];
const puzzle = puzzles.find((item) => item.id === "normal-1");
if (!puzzle) throw new Error("normal-1 is missing");

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("nyandoku-rules-seen", "1"));
  await page.goto("/#/play/normal-1");
  await expect(page.getByTestId("board")).toBeVisible();
});

test("正解と違うねこは残らず、汗は出ない", async ({ page }) => {
  const id = wrongCell(puzzle);
  await touchTap(page, id, 2);
  await expect(page.getByTestId(id)).toHaveAttribute("data-state", "mark");
  await expect(page.getByTestId("lives")).toHaveAttribute("data-lives", "2");
  await expect(page.locator("[data-sweat='true']")).toHaveCount(0);
  await expect(page.getByTestId("status")).toContainText("煮干しが1つ減りました");
});

test("動きを減らす設定では揺れない", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await expect(page.getByTestId("board")).toBeVisible();
  const id = wrongCell(puzzle);
  await touchTap(page, id, 2);
  const cell = page.getByTestId(id);
  await expect(cell).toHaveClass(/cell-shake/);
  await expect(cell).toHaveCSS("animation-name", "none");
});

function wrongCell(board: Puzzle): string {
  for (let index = 0; index < board.regions.length; index += 1) {
    if (board.givens.includes(index)) continue;
    const row = Math.floor(index / board.size);
    const col = index % board.size;
    if (board.solution[row] === col) continue;
    return `cell-${row}-${col}`;
  }
  throw new Error("no wrong cell");
}
