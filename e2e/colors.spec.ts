import { readFileSync } from "node:fs";
import type { Puzzle } from "../src/game/types.ts";
import { expect, test } from "./fixture.ts";
import { openPuzzle } from "./helpers.ts";

const PUZZLES = JSON.parse(readFileSync(new URL("../src/data/puzzles-normal.json", import.meta.url), "utf8")) as Puzzle[];
const puzzle = PUZZLES.find((item) => item.id === "normal-1")!;

test("設定の「色に文字を添える」で、マスの隅に色ごとの文字が出て、同じ色は同じ文字になる", async ({ page }) => {
  await openPuzzle(page, puzzle);
  const board = page.getByTestId("board");
  await expect(board.getByTestId("region-letter")).toHaveCount(0);

  await page.getByTestId("settings").click();
  await page.getByRole("button", { name: /色に文字を添える/ }).click();
  await expect(page.getByRole("button", { name: /色に文字を添える/ })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");

  // Every cell but the cats (whose face fills the cell) shows its letter.
  const letters = board.getByTestId("region-letter");
  await expect(letters).toHaveCount(puzzle.size * puzzle.size - puzzle.givens.length);
  // Each color has one letter, and no two colors share one.
  const pairs = await board.locator("[data-cell='true']").evaluateAll((cells) =>
    cells.filter((cell) => cell.querySelector("[data-testid='region-letter']")).map((cell) => [cell.getAttribute("data-color"), cell.querySelector("[data-testid='region-letter']")?.textContent ?? ""]),
  );
  const letterOf = new Map<string, Set<string>>();
  for (const [color, letter] of pairs) letterOf.set(color ?? "", (letterOf.get(color ?? "") ?? new Set()).add(letter ?? ""));
  expect([...letterOf.values()].every((set) => set.size === 1)).toBe(true);
  const used = [...letterOf.values()].map((set) => [...set][0]);
  expect(new Set(used).size).toBe(letterOf.size);
  expect(used.every((letter) => /^[A-K]$/.test(letter ?? ""))).toBe(true);

  // The choice is kept with the save.
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("nyandoku-save-v3") ?? "{}").settings?.regionLetters)).toBe(true);
});
