import { readFileSync } from "node:fs";
import type { Puzzle } from "../src/game/types.ts";
import { nudgeAfterMs, stuckAfterMs } from "../src/game/stuck.ts";
import { expect, test } from "./fixture.ts";
import { touchTap } from "./helpers.ts";
import { skipIntros } from "./seen.ts";
import { artifactShot } from "./shots.ts";

const puzzles = JSON.parse(readFileSync(new URL("../src/data/puzzles-normal.json", import.meta.url), "utf8")) as Puzzle[];
const puzzle = puzzles.find((item) => item.id === "normal-1")!;

function cellId(index: number) {
  return `cell-${Math.floor(index / puzzle.size)}-${index % puzzle.size}`;
}

test("しばらく正しいねこが置かれないとヒントが光り、ヒントか正しいねこで消える", async ({ page }) => {
  await page.clock.install();
  await skipIntros(page);
  await page.goto("/#/play/normal-1");
  await expect(page.getByTestId("board")).toBeVisible();
  const wrongMark = Array.from({ length: puzzle.size * puzzle.size }, (_, i) => i).find((i) => !puzzle.givens.includes(i) && puzzle.solution[Math.floor(i / puzzle.size)] !== i % puzzle.size)!;
  await touchTap(page, cellId(wrongMark), 1);
  await expect(page.getByTestId("hint")).not.toHaveAttribute("data-nudge", "true");

  // normal-1's next cat is a glance, so the hint offers itself well before the size cap.
  const wait = nudgeAfterMs(puzzle, []);
  expect(wait).toBeLessThan(stuckAfterMs(puzzle.size));
  await page.clock.fastForward(wait - 10000);
  await expect(page.getByTestId("hint")).not.toHaveAttribute("data-nudge", "true");
  await page.clock.fastForward(12000);
  await expect(page.getByTestId("hint")).toHaveAttribute("data-nudge", "true");
  await expect(page.getByTestId("status")).toContainText("ヒントで次の一手");
  await page.screenshot({ path: artifactShot("hint-nudge.png") });

  // The installed clock holds animation frames, so click without waiting for a still frame.
  await page.getByTestId("hint").dispatchEvent("click");
  await expect(page.getByTestId("hint")).not.toHaveAttribute("data-nudge", "true");

  // A right cat restarts the wait.
  const row = puzzle.givens.length > 0 ? [...Array(puzzle.size).keys()].find((r) => !puzzle.givens.some((g) => Math.floor(g / puzzle.size) === r))! : 0;
  const cat = row * puzzle.size + puzzle.solution[row]!;
  await touchTap(page, cellId(cat), 2);
  await page.clock.fastForward(nudgeAfterMs(puzzle, [cat]) - 10000);
  await expect(page.getByTestId("hint")).not.toHaveAttribute("data-nudge", "true");
});
