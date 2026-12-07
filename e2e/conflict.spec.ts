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

test("違うねこを置くと、驚いたねこが赤い枠で一瞬出てから×になり、知らせの文が赤くなる", async ({ page }) => {
  const id = wrongCell(puzzle);
  await touchTap(page, id, 2);
  const flash = page.getByTestId(id).getByTestId("wrong-cat");
  await expect(flash).toBeVisible();
  await expect(flash.getByTestId("cat-sprite")).toHaveAttribute("data-sprite", /.+/);
  await expect(page.getByTestId("status")).toHaveAttribute("data-tone", "miss");
  // Then only the × is left; the red status stays until the next move.
  await expect(flash).toHaveCount(0);
  await expect(page.getByTestId(id)).toHaveAttribute("data-state", "mark");
  await expect(page.getByTestId("status")).toHaveAttribute("data-tone", "miss");
  await touchTap(page, id, 1);
  await expect(page.getByTestId("status")).not.toHaveAttribute("data-tone", "miss");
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
