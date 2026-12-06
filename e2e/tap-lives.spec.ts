import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import type { Puzzle } from "../src/game/types.ts";
import { expect, test } from "./fixture.ts";
import { autoMarkOff, givenMarksOff, storedPoints, touchTap } from "./helpers.ts";
import { artifactShot } from "./shots.ts";
import { skipIntros } from "./seen.ts";

const puzzles = JSON.parse(readFileSync(new URL("../src/data/puzzles-normal.json", import.meta.url), "utf8")) as Puzzle[];
const puzzle = puzzles.find((item) => item.id === "normal-1");
if (!puzzle) throw new Error("normal-1 is missing");

test.beforeEach(async ({ page }) => {
  await skipIntros(page);
  await page.goto("/#/play/normal-1");
  await expect(page.getByTestId("board")).toBeVisible();
  await expect(page.getByTestId("lives")).toHaveAttribute("data-lives", "3");
});

test("1回タップと2回タップは表の6通りで、戻すは1手", async ({ page }) => {
  await autoMarkOff(page);
  const cells = emptyCells(puzzle);
  const answers = solutionCells(puzzle);
  const [emptyOnce, markOnce, left, right] = cells;
  const [emptyTwice, markTwice, catOnce, catTwice] = answers;
  if (!emptyOnce || !emptyTwice || !markOnce || !markTwice || !catOnce || !catTwice || !left || !right) throw new Error("need cells");

  await touchTap(page, emptyOnce, 1);
  await expect(page.getByTestId(emptyOnce)).toHaveAttribute("data-state", "mark");

  await touchTap(page, emptyTwice, 2);
  await expect(page.getByTestId(emptyTwice)).toHaveAttribute("data-state", "cat");
  await page.getByTestId("undo").click();
  await expect(page.getByTestId(emptyTwice)).toHaveAttribute("data-state", "empty");
  await expect(page.getByTestId("status")).toContainText("直前の手を戻しました。");

  await touchTap(page, markOnce, 1);
  await page.waitForTimeout(350);
  await touchTap(page, markOnce, 1);
  await expect(page.getByTestId(markOnce)).toHaveAttribute("data-state", "empty");

  await touchTap(page, markTwice, 1);
  await page.waitForTimeout(350);
  await touchTap(page, markTwice, 2);
  await expect(page.getByTestId(markTwice)).toHaveAttribute("data-state", "cat");

  await touchTap(page, catOnce, 2);
  await touchTap(page, catOnce, 1);
  await expect(page.getByTestId(catOnce)).toHaveAttribute("data-state", "mark");

  await touchTap(page, catTwice, 2);
  await touchTap(page, catTwice, 2);
  await expect(page.getByTestId(catTwice)).toHaveAttribute("data-state", "empty");

  await page.evaluate(
    ({ left, right }) => {
      const board = document.querySelector("[data-testid='board']");
      if (!board) throw new Error("no board");
      const point = (id: string) => {
        const node = document.querySelector(`[data-testid='${id}']`);
        if (!(node instanceof HTMLElement)) throw new Error(id);
        const rect = node.getBoundingClientRect();
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      };
      const fire = (x: number, y: number) => {
        for (const type of ["pointerdown", "pointerup"]) {
          board.dispatchEvent(
            new PointerEvent(type, {
              bubbles: true,
              cancelable: true,
              composed: true,
              pointerId: 1,
              pointerType: "touch",
              isPrimary: true,
              clientX: x,
              clientY: y,
              button: 0,
              buttons: type === "pointerdown" ? 1 : 0,
            }),
          );
        }
      };
      const a = point(left);
      const b = point(right);
      fire(a.x, a.y);
      fire(b.x, b.y);
    },
    { left, right },
  );
  await expect(page.getByTestId(left)).toHaveAttribute("data-state", "mark");
  await expect(page.getByTestId(right)).toHaveAttribute("data-state", "mark");

  const action = await page.getByTestId("board").evaluate((node) => getComputedStyle(node).touchAction);
  expect(action).toBe("none");
  const scale = await page.evaluate(() => window.visualViewport?.scale ?? 1);
  expect(scale).toBe(1);
});

test("違うねこで煮干しが減り、3回でゲームオーバー、続けると盤面が残り、最初からで戻る", async ({ page }) => {
  await givenMarksOff(page);
  await page.screenshot({ path: artifactShot("play-pixel7.png") });
  const wrong = wrongCells(puzzle, 3);
  await touchTap(page, wrong[0]!, 2);
  await expect(page.getByTestId(wrong[0]!)).toHaveAttribute("data-state", "mark");
  await expect(page.getByTestId("lives")).toHaveAttribute("data-lives", "2");
  await expect(page.locator("[data-testid='life-heart'][data-filled='true']")).toHaveCount(2);
  expect(await storedPoints(page)).toBe(0);
  await page.screenshot({ path: artifactShot("lives-hearts-pixel7.png") });

  await page.getByTestId("undo").click();
  await expect(page.getByTestId(wrong[0]!)).toHaveAttribute("data-state", "empty");
  await expect(page.getByTestId("lives")).toHaveAttribute("data-lives", "2");

  await page.reload();
  await expect(page.getByTestId("board")).toBeVisible();
  await expect(page.getByTestId("lives")).toHaveAttribute("data-lives", "2");

  await touchTap(page, wrong[0]!, 2);
  await touchTap(page, wrong[1]!, 2);
  await expect(page.getByTestId("game-over")).toBeVisible();
  await expect(page.getByRole("heading", { name: "ゲームオーバー" })).toBeVisible();
  const overCat = page.getByTestId("game-over").locator("[data-testid='cat-sprite']");
  await expect(overCat).toHaveAttribute("data-sprite", "worried");
  await expect(overCat).toHaveAttribute("src", /cat-worried/);
  await expect(page.getByTestId("game-over").locator("[data-mood='worry']")).toBeVisible();
  await expect(page.getByTestId("rating-row")).toHaveCount(0);
  expect(await storedPoints(page)).toBe(0);

  const frozen = await page.getByTestId(wrong[2]!).getAttribute("data-state");
  await touchTap(page, wrong[2]!, 2);
  await page.getByTestId("undo").click();
  await expect(page.getByTestId(wrong[2]!)).toHaveAttribute("data-state", frozen ?? "empty");
  await expect(page.getByTestId("lives")).toHaveAttribute("data-lives", "0");

  await expectNoOverlap(page);
  await page.screenshot({ path: artifactShot("lives-game-over-pixel7.png") });

  // Continue keeps the board: the wrong cats stay as ×, the lives come back.
  await page.getByTestId("continue").click();
  await expect(page.getByTestId("game-over")).toHaveCount(0);
  await expect(page.getByTestId("lives")).toHaveAttribute("data-lives", "3");
  for (const cell of wrong.slice(0, 2)) await expect(page.getByTestId(cell)).toHaveAttribute("data-state", "mark");
  // Having just run out of lives here, the hint is pointed at right away.
  await expect(page.getByTestId("hint")).toHaveAttribute("data-nudge", "true");
  await page.reload();
  await expect(page.getByTestId("board")).toBeVisible();
  await expect(page.getByTestId("lives")).toHaveAttribute("data-lives", "3");
  await expect(page.getByTestId("game-over")).toHaveCount(0);

  for (const cell of wrong) await touchTap(page, cell, 2);
  await expect(page.getByTestId("game-over")).toBeVisible();
  await page.getByTestId("retry").click();
  await expect(page.getByTestId("game-over")).toHaveCount(0);
  await expect(page.getByTestId("lives")).toHaveAttribute("data-lives", "3");
  await expect(page.getByTestId(wrong[0]!)).toHaveAttribute("data-state", "empty");
});

test("360x640でもハートとゲームオーバーが重ならない", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 360, height: 640 },
    baseURL: "http://127.0.0.1:4318",
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await skipIntros(page);
  await page.goto("/#/play/normal-1");
  await expect(page.getByTestId("board")).toBeVisible();
  await page.screenshot({ path: artifactShot("play-360.png") });
  for (const id of wrongCells(puzzle, 3)) await touchTap(page, id, 2);
  await expect(page.getByTestId("game-over")).toBeVisible();
  await expectNoOverlap(page);
  await page.screenshot({ path: artifactShot("lives-game-over-360.png") });
  await page.getByTestId("to-levels").click();
  await expect(page.getByTestId("levels-screen")).toBeVisible();
  await context.close();
});

test("1回タップの×は少し遅れて出て、2回タップのときに×が一瞬見えない", async ({ page }) => {
  await autoMarkOff(page);
  const [markCell] = emptyCells(puzzle);
  if (!markCell) throw new Error("need a cell");
  const cell = page.getByTestId(markCell);
  const mark = cell.locator(".mark-x");
  // From the keyboard there is no double tap to wait for: the × shows at once.
  await cell.focus();
  await page.keyboard.press("Enter");
  await expect(cell).toHaveAttribute("data-state", "mark");
  expect(await mark.evaluate((node) => node.classList.contains("mark-late"))).toBe(false);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(cell).toHaveAttribute("data-state", "empty");

  await touchTap(page, markCell, 1);
  await expect(cell).toHaveAttribute("data-state", "mark");
  // Right after the first tap the × is still hidden: a second tap here would turn it into a cat unseen.
  expect(Number(await mark.evaluate((node) => getComputedStyle(node).opacity))).toBeLessThan(0.1);
  await expect.poll(async () => Number(await mark.evaluate((node) => getComputedStyle(node).opacity))).toBe(1);
});

test("進むは戻した手をもう一度打ち、新しい手を打つと進めなくなる", async ({ page }) => {
  await autoMarkOff(page);
  const [markCell, other] = emptyCells(puzzle);
  const [catCell] = solutionCells(puzzle);
  if (!markCell || !other || !catCell) throw new Error("need cells");
  const redo = page.getByTestId("redo");
  await expect(redo).toHaveAttribute("aria-disabled", "true");

  await touchTap(page, markCell, 1);
  await touchTap(page, catCell, 2);
  await expect(page.getByTestId(catCell)).toHaveAttribute("data-state", "cat");
  await page.getByTestId("undo").click();
  await page.getByTestId("undo").click();
  await expect(page.getByTestId(markCell)).toHaveAttribute("data-state", "empty");
  await expect(page.getByTestId(catCell)).toHaveAttribute("data-state", "empty");
  await expect(redo).not.toHaveAttribute("aria-disabled", "true");

  // Back in the order they were taken back: the × first, then the cat.
  await redo.click();
  await expect(page.getByTestId(markCell)).toHaveAttribute("data-state", "mark");
  await expect(page.getByTestId(catCell)).toHaveAttribute("data-state", "empty");
  await expect(page.getByTestId("status")).toContainText("戻した手をもう一度打ちました。");
  // Keyboard: Ctrl+Shift+Z puts the cat back too.
  await page.keyboard.press("Control+Shift+Z");
  await expect(page.getByTestId(catCell)).toHaveAttribute("data-state", "cat");
  await expect(redo).toHaveAttribute("aria-disabled", "true");
  // aria-disabled, not disabled: it keeps focus and still answers a press (Playwright waits on it without force).
  await redo.click({ force: true });
  await expect(page.getByTestId("status")).toContainText("進められる手がありません。");
  await expect(page.getByTestId("lives")).toHaveAttribute("data-lives", "3");

  // A new move after 戻す drops what could be put back.
  await page.getByTestId("undo").click();
  await touchTap(page, other, 1);
  await expect(redo).toHaveAttribute("aria-disabled", "true");
  await redo.click({ force: true });
  await expect(page.getByTestId(catCell)).toHaveAttribute("data-state", "empty");
});

function solutionCells(board: Puzzle): string[] {
  const ids: string[] = [];
  for (let row = 0; row < board.size; row += 1) {
    const col = board.solution[row]!;
    const index = row * board.size + col;
    if (board.givens.includes(index)) continue;
    ids.push(`cell-${row}-${col}`);
  }
  return ids;
}

function emptyCells(board: Puzzle): string[] {
  const ids: string[] = [];
  for (let index = 0; index < board.regions.length; index += 1) {
    if (board.givens.includes(index)) continue;
    const row = Math.floor(index / board.size);
    const col = index % board.size;
    if (board.solution[row] === col) continue;
    ids.push(`cell-${row}-${col}`);
  }
  return ids;
}

function wrongCells(board: Puzzle, count: number): string[] {
  return emptyCells(board).slice(0, count);
}

async function expectNoOverlap(page: Page) {
  const viewport = page.viewportSize();
  const hearts = await page.getByTestId("lives").boundingBox();
  const card = await page.getByTestId("game-over-card").boundingBox();
  const retry = await page.getByTestId("retry").boundingBox();
  const list = await page.getByTestId("to-levels").boundingBox();
  const resume = await page.getByTestId("continue").boundingBox();
  expect(hearts && card && retry && list && resume && viewport).toBeTruthy();
  for (const box of [hearts!, card!, retry!, list!, resume!]) {
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(viewport!.height + 1);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport!.width + 1);
  }
  expect(intersects(hearts!, card!)).toBe(false);
  expect(intersects(retry!, list!)).toBe(false);
}

function intersects(a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}
