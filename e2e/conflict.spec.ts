import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { conflictStatus, evaluateBoard } from "../src/game/rules.ts";
import type { Puzzle } from "../src/game/types.ts";
import { expect, test } from "./fixture.ts";

const puzzles = JSON.parse(readFileSync(new URL("../src/data/puzzles-normal.json", import.meta.url), "utf8")) as Puzzle[];
const puzzle = puzzles.find((item) => item.id === "normal-1");
if (!puzzle) throw new Error("normal-1 is missing");

type Kind = "column" | "row" | "color" | "touch";

const MESSAGE: Record<Kind, string> = {
  column: "同じ列に2匹います",
  row: "同じ行に2匹います",
  color: "同じ色に2匹います",
  touch: "隣り合っています",
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("nyandoku-rules-seen", "1"));
  await page.goto("/");
  await expect(page.getByTestId("board")).toBeVisible();
});

test("ルールを破ったねこは汗と一行で知らせ、直すと消える", async ({ page }) => {
  for (const kind of ["column", "row", "color", "touch"] as const) {
    await page.getByTestId("reset").click();
    const [a, b] = pair(puzzle, kind);
    await placeCat(page, a);
    await expect(page.locator("[data-sweat='true']")).toHaveCount(0);
    await expect(page.getByTestId("status")).not.toHaveText(MESSAGE[kind]);

    await placeCat(page, b);
    const conflicts = page.locator("[data-conflict='true']");
    await expect(conflicts).toHaveCount(2);
    await expect(page.locator("[data-conflict='true'] [data-sweat='true']")).toHaveCount(2);
    await expect(page.locator("[data-mood='worry']")).toHaveCount(0);
    await expect(page.getByTestId("status")).toHaveText(MESSAGE[kind]);
    await expectInside(page);
    if (kind === "column" && process.env.NYANDOKU_CONFLICT_SHOT) {
      await page.getByTestId("status").scrollIntoViewIfNeeded();
      await page.screenshot({ path: process.env.NYANDOKU_CONFLICT_SHOT });
    }

    const shadow = await page.getByTestId(cellId(puzzle, b)).evaluate((element) => getComputedStyle(element).boxShadow);
    expect(shadow).not.toContain("214");

    await page.getByTestId(cellId(puzzle, b)).click();
    await expect(page.getByTestId(cellId(puzzle, b))).toHaveAttribute("data-state", "empty");
    await expect(page.locator("[data-sweat='true']")).toHaveCount(0);
    await expect(page.getByTestId("status")).not.toContainText("同じ列");
    await expect(page.getByTestId("status")).not.toContainText("同じ行");
    await expect(page.getByTestId("status")).not.toContainText("同じ色");
    await expect(page.getByTestId("status")).not.toContainText("隣り合って");
    await expect(page.getByTestId("status")).toContainText("空に戻しました");
  }
});

test("動きを減らす設定では汗は止まって出る", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await expect(page.getByTestId("board")).toBeVisible();
  const [a, b] = pair(puzzle, "column");
  await placeCat(page, a);
  await placeCat(page, b);
  const sweat = page.locator("[data-sweat='true']").first();
  await expect(sweat).toBeVisible();
  await expect(sweat).toHaveCSS("animation-name", "none");
  await expectInside(page);
});

function pair(board: Puzzle, kind: Kind): [number, number] {
  const givens = new Set(board.givens);
  const empty = [...board.regions.keys()].filter((index) => !givens.has(index));
  for (const left of empty) {
    if (evaluateBoard(board, [...board.givens, left]).conflictCells.length > 0) continue;
    for (const right of empty) {
      if (right <= left) continue;
      const report = evaluateBoard(board, [...board.givens, left, right]);
      if (conflictStatus(report) === MESSAGE[kind] && report.conflictCells.length === 2) return [left, right];
    }
  }
  throw new Error(`no ${kind} pair on ${board.id}`);
}

function cellId(board: Puzzle, index: number): string {
  return `cell-${Math.floor(index / board.size)}-${index % board.size}`;
}

async function placeCat(page: Page, index: number) {
  const cell = page.getByTestId(cellId(puzzle, index));
  await cell.click();
  await cell.click();
  await expect(cell).toHaveAttribute("data-state", "cat");
}

async function expectInside(page: Page) {
  const inside = await page.evaluate(() => {
    return [...document.querySelectorAll("[data-conflict='true']")].every((cell) => {
      const box = cell.getBoundingClientRect();
      return [...cell.querySelectorAll("img, [data-sweat='true']")].every((node) => {
        const rect = node.getBoundingClientRect();
        return rect.width > 0 && rect.left >= box.left - 1 && rect.right <= box.right + 1 && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1;
      });
    });
  });
  expect(inside).toBe(true);
}
