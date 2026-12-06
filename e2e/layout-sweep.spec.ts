import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import type { Puzzle } from "../src/game/types.ts";
import { CHAPTERS } from "../src/game/chapters.ts";
import { expect, test } from "./fixture.ts";
import { finishCelebration, LADDER, placeSolution, saveWith, touchTap } from "./helpers.ts";
import { layoutProblems } from "./layout-probe.ts";
import { skipIntros } from "./seen.ts";

/**
 * Every screen and dialog, at phone to desktop sizes, through the generic layout probe:
 * no text runs into other text or a button, no buttons sit on each other, nothing is cut off at
 * the sides. Each scene opens once and the same page is resized through the sizes. layout.spec.ts checks the play screen's order part by part; this one needs no list
 * of parts, so a new screen or dialog only needs a line in SCENES.
 */
const VIEWPORTS = [
  { width: 360, height: 640 },
  { width: 412, height: 915 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
  { width: 1920, height: 1080 },
];

const PUZZLES = (["normal", "hard", "ultra"] as const).flatMap(
  (pack) => JSON.parse(readFileSync(new URL(`../src/data/puzzles-${pack}.json`, import.meta.url), "utf8")) as Puzzle[],
);
const byId = (id: string) => PUZZLES.find((puzzle) => puzzle.id === id)!;
const first = byId(LADDER[0]!);
const largest = LADDER.map(byId).reduce((big, puzzle) => (puzzle.size > big.size ? puzzle : big));
const EVERYTHING_OPEN = saveWith(LADDER);

type Scene = { name: string; open: (page: Page) => Promise<void>; keepNotes?: boolean };

const SCENES: Scene[] = [
  { name: "ホーム", open: (page) => visit(page, "/#/") },
  ...CHAPTERS.map((chapter) => ({ name: `レベル一覧 ${chapter}`, open: (page: Page) => visit(page, `/#/levels/${chapter}`, EVERYTHING_OPEN) })),
  { name: "手筋集", open: (page) => visit(page, "/#/techniques") },
  { name: "今日の1問", open: (page) => visit(page, "/#/daily", saveWith(LADDER.slice(0, 5))) },
  { name: "プレイ 最初の問題", open: (page) => visit(page, `/#/play/${first.id}`) },
  { name: `プレイ いちばん大きい盤 ${largest.size}×${largest.size}`, open: (page) => visit(page, `/#/play/${largest.id}`, EVERYTHING_OPEN) },
  { name: "設定", open: (page) => fromHome(page, "settings") },
  { name: "遊び方", open: (page) => fromHome(page, "rules") },
  { name: "ねこ部屋", open: (page) => fromHome(page, "cat-room-open") },
  {
    name: "ねこ部屋 小物",
    open: async (page) => {
      await fromHome(page, "cat-room-open");
      await page.getByTestId("tab-style").click();
    },
  },
  {
    name: "新しくなったこと",
    keepNotes: true,
    open: async (page) => {
      await visit(page, "/#/");
      await expect(page.getByTestId("notes-close")).toBeVisible();
    },
  },
  {
    name: "クリア",
    open: async (page) => {
      await visit(page, `/#/play/${first.id}`);
      await placeSolution(page, first);
      await finishCelebration(page);
    },
  },
  {
    name: "クリア 章の最後の1面",
    open: async (page) => {
      const introLast = LADDER[9]!;
      await visit(page, `/#/play/${introLast}`, saveWith(LADDER.slice(0, 9)));
      await placeSolution(page, byId(introLast));
      await finishCelebration(page);
      await expect(page.getByTestId("chapter-goal")).toBeVisible();
      await expect(page.getByTestId("unlocked-note")).toBeVisible();
    },
  },
  {
    name: "ゲームオーバー",
    open: async (page) => {
      await visit(page, `/#/play/${first.id}`);
      for (const id of wrongCells(first, 3)) await touchTap(page, id, 2);
      await expect(page.getByTestId("game-over-card")).toBeVisible();
    },
  },
];

for (const scene of SCENES) {
  test(`重なり・はみ出しが無い ${scene.name}`, async ({ page }, testInfo) => {
    // Open the scene once at the narrowest size, then widen the same page step by step.
    await page.setViewportSize(VIEWPORTS[0]!);
    await skipIntros(page, { notes: !scene.keepNotes });
    await scene.open(page);
    await page.evaluate(() => document.fonts.ready);
    const found: string[] = [];
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize(viewport);
      // Let entrance transitions and resize-driven layout settle.
      await page.waitForTimeout(250);
      const problems = await layoutProblems(page);
      if (problems.length === 0) continue;
      found.push(...problems.map((problem) => `${viewport.width}×${viewport.height}: ${problem}`));
      await testInfo.attach(`${viewport.width}x${viewport.height}`, { body: await page.screenshot(), contentType: "image/png" });
    }
    expect(found, found.join("\n")).toEqual([]);
  });
}

async function visit(page: Page, url: string, save?: string) {
  if (save) await page.addInitScript((payload) => localStorage.setItem("nyandoku-save-v3", payload), save);
  await page.goto(url);
}

async function fromHome(page: Page, button: string) {
  await visit(page, "/#/");
  await page.getByTestId(button).click();
  await expect(page.getByTestId("home-screen")).toBeVisible();
  // The dialog or room opens over home.
  await page.waitForTimeout(300);
}

function wrongCells(board: Puzzle, count: number): string[] {
  const ids: string[] = [];
  for (let index = 0; index < board.regions.length && ids.length < count; index += 1) {
    const row = Math.floor(index / board.size);
    const col = index % board.size;
    if (board.givens.includes(index) || board.solution[row] === col) continue;
    ids.push(`cell-${row}-${col}`);
  }
  return ids;
}
