import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import type { Puzzle } from "../src/game/types.ts";
import { CHAPTERS } from "../src/game/chapters.ts";
import { finishCelebration, LADDER, placeSolution, saveWith, touchTap } from "./helpers.ts";

/**
 * Every screen and dialog of the game, each opened from a fresh page. Shared by the layout
 * sweep (overlap at every size) and the accessibility sweep (axe). A new screen or dialog only
 * needs a line here.
 */
const PUZZLES = (["normal", "hard", "ultra"] as const).flatMap(
  (pack) => JSON.parse(readFileSync(new URL(`../src/data/puzzles-${pack}.json`, import.meta.url), "utf8")) as Puzzle[],
);
const byId = (id: string) => PUZZLES.find((puzzle) => puzzle.id === id)!;
const first = byId(LADDER[0]!);
const largest = LADDER.map(byId).reduce((big, puzzle) => (puzzle.size > big.size ? puzzle : big));
const EVERYTHING_OPEN = saveWith(LADDER);

export type Scene = { name: string; open: (page: Page) => Promise<void>; keepNotes?: boolean };

export const SCENES: Scene[] = [
  { name: "ホーム", open: (page) => visit(page, "/#/") },
  {
    name: "ホーム 保存できないブラウザ",
    keepNotes: true,
    open: async (page) => {
      await page.addInitScript(() => {
        Object.defineProperty(window, "localStorage", {
          configurable: true,
          get() {
            throw new DOMException("The operation is insecure.", "SecurityError");
          },
        });
      });
      await page.goto("/#/");
      await page.getByRole("button", { name: "スキップ" }).click();
      await page.getByTestId("notes-close").click();
      await expect(page.getByTestId("save-trouble")).toBeVisible();
    },
  },
  ...CHAPTERS.map((chapter) => ({ name: `レベル一覧 ${chapter}`, open: (page: Page) => visit(page, `/#/levels/${chapter}`, EVERYTHING_OPEN) })),
  { name: "手筋集", open: (page) => visit(page, "/#/techniques") },
  { name: "今日の1問", open: (page) => visit(page, "/#/daily", saveWith(LADDER.slice(0, 5))) },
  { name: "プレイ 最初の問題", open: (page) => visit(page, `/#/play/${first.id}`) },
  { name: `プレイ いちばん大きい盤 ${largest.size}×${largest.size}`, open: (page) => visit(page, `/#/play/${largest.id}`, EVERYTHING_OPEN) },
  { name: "設定", open: (page) => fromHome(page, "settings") },
  {
    name: "設定 Safari",
    open: async (page) => {
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "userAgent", { get: () => "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" });
      });
      await fromHome(page, "settings");
      await expect(page.getByTestId("save-risk")).toBeVisible();
    },
  },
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
    name: "クリア 最後の章の最後の1面",
    open: async (page) => {
      const last = LADDER.at(-1)!;
      await visit(page, `/#/play/${last}`, saveWith(LADDER.slice(0, -1)));
      await placeSolution(page, byId(last));
      await finishCelebration(page);
      await expect(page.getByTestId("chapter-goal")).toBeVisible();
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
