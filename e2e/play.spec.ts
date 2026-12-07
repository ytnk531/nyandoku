import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import type { Puzzle } from "../src/game/types.ts";
import { expect, test } from "./fixture.ts";
import { autoMarkOff, givenMarksOff, LADDER, saveWith, stepOf, touchTap } from "./helpers.ts";
import { docShot } from "./shots.ts";
import { skipIntros } from "./seen.ts";

const PUZZLES = [
  ...JSON.parse(readFileSync(new URL("../src/data/puzzles-normal.json", import.meta.url), "utf8")),
  ...JSON.parse(readFileSync(new URL("../src/data/puzzles-hard.json", import.meta.url), "utf8")),
  ...JSON.parse(readFileSync(new URL("../src/data/puzzles-ultra.json", import.meta.url), "utf8")),
] as Puzzle[];

const normal = required("normal-1");
const hard = required("hard-1");
const INTRO = (JSON.parse(readFileSync(new URL("../src/data/ladder.json", import.meta.url), "utf8")) as { id: string; chapter: string }[]).filter((entry) => entry.chapter === "intro");
/** The last level of the introduction chapter (11×11). */
const wideIntro = required(INTRO.at(-1)!.id);

test.beforeEach(async ({ page }, testInfo) => {
  if (!testInfo.title.includes("遊び方")) {
    await page.addInitScript(() => localStorage.setItem("nyandoku-rules-seen", "1"));
  }
  await page.goto(testInfo.title.includes("遊び方") ? "/" : "/#/play/normal-1");
  await page.evaluate(() => document.fonts.ready);
});

test("遊び方からホーム、章のレベル一覧を経て、問題をクリアして次へ進む", async ({ page }) => {
  test.setTimeout(180_000);
  await expect(page.getByRole("dialog", { name: "にゃんどくの遊び方" })).toBeVisible();
  await page.getByRole("button", { name: "スキップ" }).click();
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await expect(page.getByTestId("env-badge")).toHaveCount(0);
  await expect(page.getByTestId("continue")).toContainText("はじめる");
  await expect(page.getByTestId("continue-level")).toHaveText("レベル 1・第1章");
  await expect(page.getByTestId("home-chapter-intro")).toHaveAttribute("data-locked", "false");
  await expect(page.getByTestId("home-chapter-group")).toHaveAttribute("data-locked", "true");

  // Home → levels → back home.
  await page.getByTestId("home-chapter-intro").click();
  await expect(page.getByRole("heading", { name: "第1章 入門" })).toBeVisible();
  await expect(page.getByTestId("level-normal-1")).toBeVisible();
  await expect(page.getByTestId("level-size-normal-1")).toHaveText(`${normal.size}×${normal.size}`);
  await page.getByTestId("back").click();
  await expect(page.getByTestId("home-screen")).toBeVisible();

  // Continue goes straight to the puzzle, and its back button says it returns home.
  await page.getByTestId("continue").click();
  await expect(page.getByTestId("play-screen")).toBeVisible();
  await expect(page.getByTestId("difficulty-label")).toHaveText("第1章");
  await expect(page.getByRole("heading", { name: "レベル 1" })).toBeVisible();
  await expect(page.getByTestId("back")).toHaveText("ホーム");
  await expect(page.getByTestId("board")).toBeVisible();
  await expect(page.getByTestId("progress")).toContainText(`/${normal.size}`);
  await expect(page.getByTestId("status")).toContainText("固定されたネコから始めましょう。");
  await page.screenshot({ path: docShot("start.png") });

  await solve(page, normal, docShot("normal-mid.png"), docShot("normal-clear.png"));
  await expect(page.getByTestId("unlocked-note")).toHaveCount(0);
  await page.getByTestId("next-level").click();
  await expect(page.getByRole("heading", { name: "レベル 2" })).toBeVisible();
  // "次へ" replaced the screen, so back still returns home, not to level 1.
  await page.getByTestId("back").click();
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await expect(page.getByTestId("continue")).toContainText("つづきから");
  await expect(page.getByTestId("continue-level")).toHaveText("レベル 2・第1章");

  // Picked from the level list, back says it returns to the list.
  const hardStep = stepOf(hard.id);
  await page.getByTestId("home-chapter-intro").click();
  await page.getByTestId(`level-${hard.id}`).click();
  await expect(page.getByRole("heading", { name: `レベル ${hardStep}` })).toBeVisible();
  await expect(page.getByTestId("back")).toHaveText("レベル一覧");
  await expect(page.getByTestId("progress")).toContainText(`/${hard.size}`);
  await page.getByTestId("back").click();
  await expect(page.getByRole("heading", { name: "第1章 入門" })).toBeVisible();
  await page.getByTestId(`level-${hard.id}`).click();
  await solve(page, hard, docShot("hard-mid.png"), docShot("hard-clear.png"));
  await page.getByTestId("next-level").click();
  await expect(page.getByRole("heading", { name: `レベル ${hardStep + 1}` })).toBeVisible();

  // The last level of the introduction.
  await page.getByTestId("back").click();
  await expect(page.getByRole("heading", { name: "第1章 入門" })).toBeVisible();
  await page.getByTestId(`level-${wideIntro.id}`).click();
  await expect(page.getByRole("heading", { name: `レベル ${stepOf(wideIntro.id)}` })).toBeVisible();
  await expect(page.getByTestId("progress")).toContainText(`/${wideIntro.size}`);
  await expect(page.getByTestId("board")).toBeVisible();
  await page.screenshot({ path: docShot("ultra-board.png") });
  await solve(page, wideIntro, docShot("ultra-mid.png"), docShot("ultra-clear.png"));
  await page.getByTestId("clear-to-levels").click();
  await expect(page.getByRole("heading", { name: "第1章 入門" })).toBeVisible();
  await page.getByTestId("chapter-attack").click();
  await expect(page.getByRole("heading", { name: "第2章 色ふさぎ" })).toBeVisible();
  // The tab switch replaced the list, so back from the list goes home.
  await page.getByTestId("back").click();
  await expect(page.getByTestId("home-screen")).toBeVisible();
});

test("ブラウザの戻るでも、ひとつ前の画面に戻る", async ({ page }) => {
  await page.goto("/#/");
  await page.getByTestId("home-chapter-intro").click();
  await page.getByTestId(`level-${LADDER[1]}`).click();
  await expect(page.getByRole("heading", { name: "レベル 2" })).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId("levels-screen")).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId("home-screen")).toBeVisible();
  await page.goForward();
  await expect(page.getByTestId("levels-screen")).toBeVisible();
});

test("ロック中のレベルを直接開こうとすると、レベル一覧に戻る", async ({ page }) => {
  await page.goto("/#/play/normal-30");
  await expect(page.getByTestId("levels-screen")).toBeVisible();
  await expect(page.getByRole("heading", { name: "第3章 2色の数え上げ" })).toBeVisible();
  await page.getByTestId("back").click();
  await expect(page.getByTestId("home-screen")).toBeVisible();
});

test("ゲームの途中で再読み込みしても同じ問題が開き、戻るはレベル一覧へ", async ({ page }) => {
  // Reload only after the first load settles: reloading mid-load cancels its chunk and icon requests.
  await expect(page.getByTestId("board")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.reload();
  await expect(page.getByRole("heading", { name: "レベル 1" })).toBeVisible();
  await expect(page.getByTestId("back")).toHaveText("レベル一覧");
  await page.getByTestId("back").click();
  await expect(page.getByRole("heading", { name: "第1章 入門" })).toBeVisible();
  await page.getByTestId("back").click();
  await expect(page.getByTestId("home-screen")).toBeVisible();
});

test("オフラインでも盤面が開く", async ({ page }) => {
  test.setTimeout(90_000);
  await expect(page.getByTestId("play-screen")).toBeVisible();
  await page.waitForFunction(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    return Boolean(registration?.active);
  });
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await expect(page.getByTestId("board")).toBeVisible();
  await page.context().setOffline(true);
  // Chromium reports the navigation as offline even when the service worker serves the page.
  await page.reload({ waitUntil: "commit" }).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    if (!message.includes("ERR_INTERNET_DISCONNECTED")) throw error;
  });
  await expect(page.getByTestId("play-screen")).toBeVisible();
  await expect(page.getByTestId("board")).toBeVisible();
  await expect(page.getByRole("heading", { name: "レベル 1" })).toBeVisible();
  const id = await page.locator("[data-cell='true'][data-state='empty']").first().getAttribute("data-testid");
  if (!id) throw new Error("no empty cell");
  await page.getByTestId(id).click();
  await expect(page.getByTestId(id)).toHaveAttribute("data-state", "mark");
});

test("Service Worker が付いたあとでも、再読み込みで新しく出した版が開く", async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.waitForFunction(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    return Boolean(registration?.active);
  });
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await expect(page.getByTestId("board")).toBeVisible();

  // Stand in for a new deploy: the server now answers the page with a newer HTML.
  // context.route also sees the requests the service worker sends to the network.
  await context.route(
    (url) => url.pathname === "/" || url.pathname === "/index.html",
    async (route) => {
      const response = await route.fetch();
      const html = (await response.text()).replace("<head>", '<head><meta name="nyandoku-deploy" content="next">');
      await route.fulfill({ response, body: html });
    },
  );
  await page.reload();
  await expect(page.locator('meta[name="nyandoku-deploy"]')).toHaveAttribute("content", "next");
  await expect(page.getByTestId("board")).toBeVisible();
});

test("locks levels beyond the first ten", async ({ page }) => {
  await page.getByTestId("back").click();
  await expect(page.getByTestId("unlocked-count")).toHaveText(`${INTRO.length}/${INTRO.length} 解放済み`);
  await page.getByTestId("chapter-attack").click();
  // The first ten levels are open: the intro and the start of the attack chapter.
  await expect(page.getByTestId("unlocked-count")).toHaveText(`${10 - INTRO.length}/12 解放済み`);
  await expect(page.getByTestId("level-jump")).toHaveCount(0);
  await expect(page.locator("[data-tier]")).toHaveCount(0);
  const eleventh = LADDER[10]!;
  await expect(page.getByTestId(`level-${eleventh}`)).toHaveAttribute("data-locked", "true");
  await page.getByTestId(`level-${eleventh}`).click();
  await expect(page.getByTestId("lock-message")).toContainText("レベル 11はまだロックされています。");
  // Read out by screen readers: the note lands in a live region that was already there.
  await expect(page.getByRole("status").filter({ has: page.getByTestId("lock-message") })).toHaveCount(1);
  await expect(page.getByTestId("levels-screen")).toBeVisible();
});

test("touch drag marks from an empty cell and erases from a ×", async ({ page }) => {
  await autoMarkOff(page);
  await page.getByTestId("reset").click();
  const run = await emptyRun(page, 6);
  const cells = run.slice(0, 3).map((id) => page.getByTestId(id));
  for (const cell of cells) await expect(cell).toHaveAttribute("data-state", "empty");

  await touchDrag(page, await Promise.all(run.slice(0, 3).map((id) => center(page, id))));
  for (const cell of cells) await expect(cell).toHaveAttribute("data-state", "mark");
  await expect(page.getByTestId("status")).toContainText("3マスに×印を付けました。");

  await page.getByTestId("undo").click();
  for (const cell of cells) await expect(cell).toHaveAttribute("data-state", "empty");

  const tapId = run[3]!;
  const tap = await center(page, tapId);
  await page.touchscreen.tap(tap.x, tap.y);
  await expect(page.getByTestId(tapId)).toHaveAttribute("data-state", "mark");
  await page.waitForTimeout(350);
  await page.touchscreen.tap(tap.x, tap.y);
  await expect(page.getByTestId(tapId)).toHaveAttribute("data-state", "empty");
  const catId = await emptySolution(page, normal);
  await touchTap(page, catId, 2);
  await expect(page.getByTestId(catId)).toHaveAttribute("data-state", "cat");
  await page.getByTestId("undo").click();
  await expect(page.getByTestId(catId)).toHaveAttribute("data-state", "empty");
  await touchTap(page, catId, 2);
  await expect(page.getByTestId(catId)).toHaveAttribute("data-state", "cat");

  const rest = run.filter((id) => id !== catId);
  const markedId = rest[0]!;
  const nextId = rest[1]!;
  const marked = await center(page, markedId);
  await page.touchscreen.tap(marked.x, marked.y);
  await expect(page.getByTestId(markedId)).toHaveAttribute("data-state", "mark");
  await touchDrag(page, [await center(page, nextId), marked]);
  await expect(page.getByTestId(markedId)).toHaveAttribute("data-state", "mark");
  await expect(page.getByTestId(nextId)).toHaveAttribute("data-state", "mark");
  await expect(page.getByTestId("status")).toContainText("1マスに×印を付けました。");

  // A stroke that starts on a × erases the ×s it crosses.
  await touchDrag(page, [marked, await center(page, nextId)]);
  await expect(page.getByTestId(markedId)).toHaveAttribute("data-state", "empty");
  await expect(page.getByTestId(nextId)).toHaveAttribute("data-state", "empty");
  await expect(page.getByTestId("status")).toContainText("2マスの×印を消しました。");
  await page.getByTestId("undo").click();
  await expect(page.getByTestId(markedId)).toHaveAttribute("data-state", "mark");
  await expect(page.getByTestId(nextId)).toHaveAttribute("data-state", "mark");

  const neighbor = await neighborId(page, catId);
  await touchDrag(page, [await center(page, catId), await center(page, neighbor)]);
  await expect(page.getByTestId(catId)).toHaveAttribute("data-state", "cat");
  await expect(page.getByTestId(neighbor)).toHaveAttribute("data-state", "empty");
});

test("undo, hint, and saved progress", async ({ page }) => {
  await givenMarksOff(page);
  const cell = page.getByTestId("cell-0-0");
  const state = await cell.getAttribute("data-state");
  const target = state === "given" ? page.getByTestId("cell-0-1") : cell;
  await target.click();
  await expect(target).toHaveAttribute("data-state", "mark");
  await page.getByTestId("undo").click();
  await expect(page.getByTestId("status")).toContainText("直前の手を戻しました。");
  await target.click();
  await page.getByTestId("hint").click();
  await expect(page.getByTestId("hint-card")).toHaveAttribute("data-hint-step", "1");
  await expect(page.locator("[data-hint='true']")).toHaveCount(0);
  expect(await page.locator("[data-hint-focus='true']").count()).toBeGreaterThan(0);
  await page.getByTestId("hint").click();
  await expect(page.getByTestId("hint-card")).toHaveAttribute("data-hint-step", "2");
  expect(await page.locator("[data-hint='true']").count()).toBeGreaterThan(0);

  await page.reload();
  await expect(page.getByTestId("board")).toBeVisible();
  await expect(target).toHaveAttribute("data-state", "mark");
});

test("no horizontal scroll at 360px, including an 11×11 board", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 360, height: 740 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  await skipIntros(page);
  await page.addInitScript((payload) => {
    localStorage.setItem("nyandoku-save-v3", payload);
  }, saveWith(LADDER.slice(0, 30)));
  await page.goto("/");
  await expectNoHorizontalScroll(page);
  await page.getByTestId("home-chapter-attack").click();
  await expectNoHorizontalScroll(page);
  await page.getByTestId("level-ultra-1").click();
  await expect(page.getByTestId("board")).toBeVisible();
  await expectNoHorizontalScroll(page);
  await page.getByTestId("back").click();
  await page.getByTestId("chapter-pair").click();
  await expectNoHorizontalScroll(page);
  await page.getByTestId("chapter-intro").click();
  const first = PUZZLES.filter((puzzle) => puzzle.size === 11 && stepOf(puzzle.id) <= 10)[0];
  if (!first) throw new Error("no unlocked 11×11 puzzle");
  await page.getByTestId(`level-${first.id}`).click();
  await expect(page.getByRole("heading", { name: `レベル ${stepOf(first.id)}` })).toBeVisible();
  await expect(page.getByTestId("progress")).toContainText("/11");
  await expect(page.getByTestId("board").locator("[data-cell='true']")).toHaveCount(121);
  await expectNoHorizontalScroll(page);
  await page.getByTestId("hint").click();
  await expectNoHorizontalScroll(page);
  expect(problems, problems.join("\n")).toEqual([]);
  await context.close();
});

function required(id: string): Puzzle {
  const puzzle = PUZZLES.find((item) => item.id === id);
  if (!puzzle) throw new Error(`${id} is missing`);
  return puzzle;
}

async function solve(page: Page, puzzle: Puzzle, midPath: string, clearPath: string) {
  const first = firstSolutionCell(puzzle);
  const firstId = `cell-${first.row}-${first.col}`;
  const firstCell = page.getByTestId(firstId);
  await touchTap(page, firstId, 2);
  await expect(firstCell).toHaveAttribute("data-state", "cat");
  await page.screenshot({ path: midPath });
  await page.waitForTimeout(1200);

  for (let row = 0; row < puzzle.size; row += 1) {
    const col = puzzle.solution[row]!;
    const index = row * puzzle.size + col;
    if (puzzle.givens.includes(index)) continue;
    if (row === first.row && col === first.col) continue;
    const id = `cell-${row}-${col}`;
    await touchTap(page, id, 2);
  }

  const celebration = page.getByTestId("clear-celebration");
  const win = page.getByTestId("win-screen");
  await expect(celebration.or(win)).toBeVisible();
  if (await celebration.isVisible()) await celebration.click();
  await expect(win).toBeVisible();
  await expect(page.getByRole("heading", { name: "クリア！" })).toBeVisible();
  await expect(page.getByTestId("clear-time")).toContainText("クリアタイム");
  await expect(page.getByTestId("clear-time")).not.toContainText("0:00");
  await page.screenshot({ path: clearPath, fullPage: true });
}

async function emptyRun(page: Page, needed: number): Promise<string[]> {
  const cells = page.locator("[data-cell='true']");
  const count = await cells.count();
  const size = Math.round(Math.sqrt(count));
  const empty: number[] = [];
  for (let index = 0; index < count; index += 1) {
    if ((await cells.nth(index).getAttribute("data-state")) === "empty") empty.push(index);
  }
  for (let row = 0; row < size; row += 1) {
    const cols = empty.filter((index) => Math.floor(index / size) === row).map((index) => index % size);
    if (cols.length < needed) continue;
    return cols.slice(0, needed).map((col) => `cell-${row}-${col}`);
  }
  throw new Error("no empty row");
}

async function emptySolution(page: Page, puzzle: Puzzle): Promise<string> {
  for (let row = 0; row < puzzle.size; row += 1) {
    const col = puzzle.solution[row]!;
    const index = row * puzzle.size + col;
    if (puzzle.givens.includes(index)) continue;
    const id = `cell-${row}-${col}`;
    if ((await page.getByTestId(id).getAttribute("data-state")) === "empty") return id;
  }
  throw new Error("no empty solution cell");
}

async function neighborId(page: Page, testId: string): Promise<string> {
  const match = /^cell-(\d+)-(\d+)$/.exec(testId);
  if (!match) throw new Error(testId);
  const row = Number(match[1]);
  const col = Number(match[2]);
  for (const [nextRow, nextCol] of [
    [row, col + 1],
    [row + 1, col],
    [row, col - 1],
    [row - 1, col],
  ]) {
    const id = `cell-${nextRow}-${nextCol}`;
    const cell = page.getByTestId(id);
    if ((await cell.count()) === 0) continue;
    if ((await cell.getAttribute("data-state")) === "empty") return id;
  }
  throw new Error("no empty neighbor");
}

async function center(page: Page, testId: string): Promise<{ x: number; y: number }> {
  const box = await page.getByTestId(testId).boundingBox();
  if (!box) throw new Error(`${testId} has no box`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function touchDrag(page: Page, points: { x: number; y: number }[]) {
  const client = await page.context().newCDPSession(page);
  const [start, ...rest] = points;
  if (!start) throw new Error("drag needs a point");
  await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: start.x, y: start.y, id: 1 }] });
  let previous = start;
  for (const point of rest) {
    const steps = 6;
    for (let step = 1; step <= steps; step += 1) {
      const x = previous.x + ((point.x - previous.x) * step) / steps;
      const y = previous.y + ((point.y - previous.y) * step) / steps;
      await client.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y, id: 1 }] });
    }
    previous = point;
  }
  await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await client.detach();
}

function firstSolutionCell(puzzle: Puzzle): { row: number; col: number } {
  for (let row = 0; row < puzzle.solution.length; row += 1) {
    const col = puzzle.solution[row]!;
    if (!puzzle.givens.includes(row * puzzle.size + col)) return { row, col };
  }
  return { row: 0, col: puzzle.solution[0]! };
}

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

test("新しい手筋が初めて出る問題で、図つきの紹介が1度だけ出る", async ({ page }) => {
  await page.addInitScript((payload) => {
    localStorage.setItem("nyandoku-rules-seen", "1");
    // Seed once: the reload later in this test must keep what the app wrote.
    if (!localStorage.getItem("e2e-seeded")) {
      localStorage.setItem("nyandoku-save-v3", payload);
      localStorage.setItem("e2e-seeded", "1");
    }
  }, saveWith(LADDER.slice(0, 10)));
  // beforeEach already opened the app; a hash change alone would not run the seed above.
  // Let its puzzle pack finish loading first, or leaving the page aborts that request.
  await page.waitForLoadState("networkidle");
  await page.goto("/#/levels/attack");
  await page.reload();
  await expect(page.getByTestId("levels-screen")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.getByTestId("level-normal-6").click();
  const intro = page.getByTestId("technique-intro");
  await expect(intro).toBeVisible();
  const first = await intro.getAttribute("data-technique");
  await page.getByTestId("technique-next").click();
  if (await intro.isVisible()) {
    expect(await intro.getAttribute("data-technique")).not.toBe(first);
    await page.getByTestId("technique-next").click();
  }
  await expect(intro).toHaveCount(0);
  const seen = await page.evaluate(() => JSON.parse(localStorage.getItem("nyandoku-techniques-seen") ?? "[]") as string[]);
  expect(seen).toContain(first);
  await page.waitForLoadState("networkidle");
});

test("自動で×: ねこを置くと、置けなくなった空きマスに×が付き、戻すで一緒に消える", async ({ page }) => {
  await page.getByTestId("reset").click();
  const catId = await emptySolution(page, normal);
  const neighbor = await neighborId(page, catId);
  await expect(page.getByTestId(neighbor)).toHaveAttribute("data-state", "empty");
  await touchTap(page, catId, 2);
  await expect(page.getByTestId(catId)).toHaveAttribute("data-state", "cat");
  await expect(page.getByTestId(neighbor)).toHaveAttribute("data-state", "mark");
  await page.getByTestId("undo").click();
  await expect(page.getByTestId(catId)).toHaveAttribute("data-state", "empty");
  await expect(page.getByTestId(neighbor)).toHaveAttribute("data-state", "empty");
});

test("固定ネコのまわりに×: 始めから×が付き、戻すでは消えず、設定オフで消える", async ({ page }) => {
  const given = normal.givens[0]!;
  const row = Math.floor(given / normal.size);
  const col = given % normal.size;
  const sameRow = `cell-${row}-${col === 0 ? 1 : 0}`;
  await expect(page.getByTestId(`cell-${row}-${col}`)).toHaveAttribute("data-state", "given");
  await expect(page.getByTestId(sameRow)).toHaveAttribute("data-state", "mark");
  await expect(page.getByTestId("status")).toContainText("固定されたネコから始めましょう。");

  // The marks are the starting position: undo has nothing to take back.
  await page.getByTestId("undo").click();
  await expect(page.getByTestId(sameRow)).toHaveAttribute("data-state", "mark");

  // Reopening an untouched board is not "続きから".
  await page.reload();
  await expect(page.getByTestId(sameRow)).toHaveAttribute("data-state", "mark");
  await expect(page.getByTestId("status")).toContainText("固定されたネコから始めましょう。");

  // Off: the untouched board drops them at once; reset keeps it empty.
  await page.getByRole("button", { name: "設定" }).click();
  const toggle = page.getByRole("button", { name: /固定ネコのまわりに×/ });
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await toggle.click();
  await page.getByRole("button", { name: "とじる" }).click();
  await expect(page.getByTestId(sameRow)).toHaveAttribute("data-state", "empty");
  await page.getByTestId("reset").click();
  await expect(page.getByTestId(sameRow)).toHaveAttribute("data-state", "empty");
});

test("ホームの手筋集で、手筋をまとめて読み返せる", async ({ page }) => {
  // beforeEach already opened a puzzle, so set the seen list and load home afresh.
  await page.evaluate(() => localStorage.setItem("nyandoku-techniques-seen", JSON.stringify(["lock"])));
  await page.goto("/#/");
  await page.reload();
  await page.getByTestId("techniques").click();
  await expect(page).toHaveURL(/#\/techniques$/);
  const entries = page.getByTestId("technique-entry");
  await expect(entries).toHaveCount(4);
  await expect(entries.first()).toHaveAttribute("data-technique", "lock");
  await expect(entries.first().getByTestId("technique-unmet")).toHaveCount(0);
  await expect(page.getByTestId("technique-unmet")).toHaveCount(3);
  await page.getByTestId("back").click();
  await expect(page.getByTestId("home-screen")).toBeVisible();
});

test("手を進めた盤のリセットは、確かめてから盤を消す（やめる・Escape では消えない）", async ({ page }) => {
  await autoMarkOff(page);
  const [id] = await emptyRun(page, 1);
  const cell = page.getByTestId(id!);
  await touchTap(page, id!, 1);
  await expect(cell).toHaveAttribute("data-state", "mark");

  const reset = page.getByTestId("reset");
  const dialog = page.getByRole("dialog", { name: "盤面をリセットしますか？" });
  await reset.click();
  await expect(dialog).toBeVisible();
  await page.getByTestId("reset-cancel").click();
  await expect(dialog).toHaveCount(0);
  await expect(cell).toHaveAttribute("data-state", "mark");
  await expect(reset).toBeFocused();

  await reset.click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(cell).toHaveAttribute("data-state", "mark");

  await reset.click();
  await page.getByTestId("reset-confirm-yes").click();
  await expect(dialog).toHaveCount(0);
  await expect(cell).toHaveAttribute("data-state", "empty");
  // An untouched board has nothing to lose: no question.
  await reset.click();
  await expect(dialog).toHaveCount(0);
  // 戻す and リセット are plain buttons; only ヒント switches on and off.
  await expect(reset).not.toHaveAttribute("aria-pressed");
  await expect(page.getByTestId("undo")).not.toHaveAttribute("aria-pressed");
  await expect(page.getByTestId("hint")).toHaveAttribute("aria-pressed", "false");
});
