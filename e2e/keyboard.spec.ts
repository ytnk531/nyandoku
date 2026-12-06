import { readFileSync } from "node:fs";
import type { Puzzle } from "../src/game/types.ts";
import { expect, test } from "./fixture.ts";
import { finishCelebration, givenMarksOff, levelTitle, openPuzzle } from "./helpers.ts";
import { skipIntros } from "./seen.ts";

const PUZZLES = JSON.parse(readFileSync(new URL("../src/data/puzzles-normal.json", import.meta.url), "utf8")) as Puzzle[];
const puzzle = PUZZLES.find((item) => item.id === "normal-1")!;

test("キーボードだけで×とネコを置き、戻して、最後まで解ける", async ({ page }) => {
  await openPuzzle(page, puzzle);
  await givenMarksOff(page);
  const board = page.getByTestId("board");
  await expect(board).toHaveAttribute("aria-label", /矢印キー/);

  // Tab enters the board once: only one cell is in the tab order.
  await expect(board.locator("[data-cell='true'][tabindex='0']")).toHaveCount(1);

  const start = puzzle.givens.includes(0) ? 1 : 0;
  const first = page.locator(`[data-index='${start}']`);
  await first.focus();
  await page.keyboard.press("Enter");
  await expect(first).toHaveAttribute("data-state", "mark");
  await expect(first).toHaveAttribute("aria-label", /のエリア、×$/);

  await page.keyboard.press("ControlOrMeta+z");
  await expect(first).toHaveAttribute("data-state", "empty");

  // Walk to each solution cell with the arrow keys and place the cat with C.
  let at = start;
  for (let row = 0; row < puzzle.size; row += 1) {
    const target = row * puzzle.size + puzzle.solution[row]!;
    if (puzzle.givens.includes(target)) continue;
    const [fromRow, fromCol] = [Math.floor(at / puzzle.size), at % puzzle.size];
    const [toRow, toCol] = [row, puzzle.solution[row]!];
    for (let step = fromRow; step < toRow; step += 1) await page.keyboard.press("ArrowDown");
    for (let step = fromRow; step > toRow; step -= 1) await page.keyboard.press("ArrowUp");
    for (let step = fromCol; step < toCol; step += 1) await page.keyboard.press("ArrowRight");
    for (let step = fromCol; step > toCol; step -= 1) await page.keyboard.press("ArrowLeft");
    const cell = page.locator(`[data-index='${target}']`);
    await expect(cell).toBeFocused();
    await page.keyboard.press("c");
    await expect(cell).toHaveAttribute("data-state", "cat");
    at = target;
  }
  await finishCelebration(page);
});

test("設定はフォーカスを中に移し、Escape で閉じて元のボタンに戻す", async ({ page }) => {
  await openPuzzle(page, puzzle);
  const opener = page.getByRole("button", { name: "設定" });
  await opener.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "設定" });
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true);
  // Tab stays inside the dialog.
  for (let count = 0; count < 12; count += 1) await page.keyboard.press("Tab");
  expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test("ダイアログの枠にキーボードで来たときは、枠に印が付く", async ({ page }) => {
  await openPuzzle(page, puzzle);
  await page.getByRole("button", { name: "設定" }).focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "設定" });
  await expect(dialog).toBeVisible();
  // The frame itself takes focus so a long dialog scrolls with the arrow keys; Tab cycles back to it.
  for (let count = 0; count < 40; count += 1) {
    if (await dialog.evaluate((node) => node === document.activeElement)) break;
    await page.keyboard.press("Shift+Tab");
  }
  await expect(dialog).toBeFocused();
  expect(await dialog.evaluate((node) => getComputedStyle(node).boxShadow)).toContain("rgb(224, 122, 95)");
});

test("遊び方は Escape でも閉じられ、次からは出ない", async ({ page }) => {
  await page.goto("/");
  const rules = page.getByRole("dialog", { name: "にゃんどくの遊び方" });
  await expect(rules).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(rules).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("タブの題名が今いる画面を表す", async ({ page }) => {
  await page.goto("/#/");
  // Close the first-run rules once it is open: Escape pressed before it appears does nothing.
  const rules = page.getByRole("dialog");
  await expect(rules).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(rules).toHaveCount(0);
  await expect(page).toHaveTitle("にゃんどく");
  await page.goto("/#/techniques");
  await expect(page).toHaveTitle("手筋集 | にゃんどく");
  await page.goto("/#/levels/intro");
  await expect(page).toHaveTitle("入門のレベル | にゃんどく");
  await openPuzzle(page, puzzle);
  await expect(page).toHaveTitle(/^レベル \d+ \| にゃんどく$/);
});

test("キーボードで解き終えると、フォーカスが次のレベルへ移る", async ({ page }) => {
  await openPuzzle(page, puzzle);
  for (let row = 0; row < puzzle.size; row += 1) {
    const target = row * puzzle.size + puzzle.solution[row]!;
    if (puzzle.givens.includes(target)) continue;
    await page.locator(`[data-index='${target}']`).focus();
    await page.keyboard.press("c");
  }
  await expect(page.getByTestId("announce")).toContainText("クリアしました。");
  await finishCelebration(page);
  await expect(page.getByTestId("next-level")).toBeFocused();
});

test("ヒントの文が読み上げ用の欄にも入る", async ({ page }) => {
  await openPuzzle(page, puzzle);
  await expect(page.getByTestId("announce")).toHaveText("");
  await page.getByTestId("hint").click();
  const lines = page.getByTestId("hint-card").locator("span.block");
  const look = await lines.first().innerText();
  const again = await lines.nth(1).innerText();
  await expect(page.getByTestId("announce")).toHaveText(`ヒント。${look} ${again}`);
  // The card's name is its visible text, so a screen reader on the card hears the same.
  await expect(page.getByTestId("hint-card")).toHaveAccessibleName(`ヒント。 ${look} ${again} タップか Escape で閉じます。`);
  // The bar under the card is only out of sight: a screen reader still reaches the title and the way back.
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.getByRole("button", { name: /へ戻る$/ })).toHaveCount(1);
  await page.getByTestId("hint").click();
  await expect(page.getByTestId("hint-card")).toHaveAttribute("data-hint-step", "2");
  const shown = await lines.first().innerText();
  await expect(page.getByTestId("announce")).toHaveText(`ヒント。${shown}`);
  // Escape puts the card away, like a tap on it.
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("hint-card")).toHaveCount(0);
  // Closing the card from the card itself leaves focus on ヒント, not at the top of the page.
  await page.getByTestId("hint").press("Enter");
  await page.getByTestId("hint-card").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("hint-card")).toHaveCount(0);
  await expect(page.getByTestId("hint")).toBeFocused();
});

test("画面が替わると、押したボタンが消えても読み上げとキーボードは見出しか、戻った画面ではさっき押した所から始まる", async ({ page }) => {
  await skipIntros(page);
  await page.goto("/#/levels/intro");
  const level = page.getByTestId("level-normal-1");
  await level.focus();
  await page.keyboard.press("Enter");
  const title = page.getByRole("heading", { level: 1 });
  await expect(title).toContainText(levelTitle(puzzle));
  await expect(title).toBeFocused();

  await page.getByTestId("back").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("levels-screen")).toBeVisible();
  // Back on the list, focus is on the level just played, not at the top.
  await expect(level).toBeFocused();

  // A screen first seen starts at its heading.
  await page.getByTestId("back").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "にゃんどく" })).toBeFocused();
});
