import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import type { Puzzle } from "../src/game/types.ts";
import { expect, test } from "./fixture.ts";
import { finishCelebration, levelTitle, placeSolution, storedPoints } from "./helpers.ts";
import { artifactShot } from "./shots.ts";

type Box = { x: number; y: number; width: number; height: number };

function intersects(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

async function expectClearOnBoard(page: Page) {
  const banner = await page.getByTestId("clear-banner").boundingBox();
  const board = await page.getByTestId("board").boundingBox();
  const bar = await page.getByTestId("rating-row").boundingBox();
  const next = await page.getByTestId("next-level").boundingBox();
  const viewport = page.viewportSize();
  expect(banner && board && bar && next && viewport).toBeTruthy();
  const centerX = banner!.x + banner!.width / 2;
  const centerY = banner!.y + banner!.height / 2;
  expect(centerX).toBeGreaterThan(board!.x);
  expect(centerX).toBeLessThan(board!.x + board!.width);
  expect(centerY).toBeGreaterThan(board!.y);
  expect(centerY).toBeLessThan(board!.y + board!.height);
  for (const box of [banner!, bar!, next!]) {
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(viewport!.height + 1);
  }
  expect(intersects(banner!, bar!)).toBe(false);
  expect(intersects(banner!, next!)).toBe(false);
  expect(intersects(bar!, next!)).toBe(false);
}

const puzzles = JSON.parse(readFileSync(new URL("../src/data/puzzles-normal.json", import.meta.url), "utf8")) as Puzzle[];

test("評価は残り、飛ばすと記録せず、次へは画面の中にある", async ({ page }) => {
  const first = puzzles.find((puzzle) => puzzle.id === "normal-1");
  const second = puzzles.find((puzzle) => puzzle.id === "normal-2");
  expect(first && second).toBeTruthy();
  await page.addInitScript(() => {
    localStorage.setItem("nyandoku-rules-seen", "1");
  });
  await page.goto("/#/play/normal-1");
  await expect(page.getByRole("heading", { name: levelTitle(first!), exact: true })).toBeVisible();
  await placeSolution(page, first!);
  await finishCelebration(page);
  const next = page.getByTestId("next-level");
  const box = await next.boundingBox();
  const viewport = page.viewportSize();
  expect(box && viewport).toBeTruthy();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport!.height + 1);
  await expectClearOnBoard(page);
  await expect(page.getByTestId("clear-banner").locator("[data-testid=cat-sprite]")).toBeVisible();
  await page.screenshot({ path: artifactShot("clear-banner-pixel7.png") });
  await next.click();
  await expect(page.getByRole("heading", { name: levelTitle(second!), exact: true })).toBeVisible();
  const skipped = await page.evaluate(() => JSON.parse(localStorage.getItem("nyandoku-save-v3") ?? "{}") as { ratings?: Record<string, unknown> });
  expect(skipped.ratings ?? {}).toEqual({});

  await placeSolution(page, second!);
  await finishCelebration(page);
  const points = await storedPoints(page);
  await page.getByTestId("rate-good").click();
  await page.getByTestId("reason-spark").click();
  await page.getByTestId("rate-text-toggle").click();
  await page.getByTestId("rate-text").fill("ひらめいた");
  await page.getByTestId("rate-text").blur();
  await expect(page.getByTestId("next-level")).toBeVisible();
  const afterChips = await page.getByTestId("next-level").boundingBox();
  expect(afterChips!.y + afterChips!.height).toBeLessThanOrEqual(viewport!.height + 1);
  await expectClearOnBoard(page);
  await page.waitForFunction(() => {
    const raw = localStorage.getItem("nyandoku-save-v3") ?? "";
    return raw.includes("spark") && raw.includes("ひらめいた");
  });
  expect(await storedPoints(page)).toBe(points);
  await page.reload();
  await expect(page.getByTestId("board")).toBeVisible();
  expect(await storedPoints(page)).toBe(points);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("nyandoku-save-v3") ?? "{}") as { ratings: Record<string, { rating: string; reasons: string[]; text: string }> });
  const rating = Object.values(saved.ratings)[0];
  expect(rating?.rating).toBe("good");
  expect(rating?.reasons).toContain("spark");
  expect(rating?.text).toBe("ひらめいた");
});

test("360x640でも次へが画面の中にある", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 360, height: 640 },
    baseURL: "http://127.0.0.1:4318",
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await page.addInitScript(() => {
    localStorage.setItem("nyandoku-rules-seen", "1");
    localStorage.setItem("nyandoku-notes-seen", "2026-12-06-color-shapes");
    localStorage.setItem("nyandoku-techniques-seen", JSON.stringify(["lock", "attack", "count-2", "count-n"]));
  });
  const puzzle = puzzles.find((item) => item.id === "normal-1");
  await page.goto("/#/play/normal-1");
  await expect(page.getByRole("heading", { name: levelTitle(puzzle!), exact: true })).toBeVisible();
  await placeSolution(page, puzzle!);
  await finishCelebration(page);
  await expectClearOnBoard(page);
  await page.screenshot({ path: artifactShot("clear-banner-360.png") });
  await page.getByTestId("rate-good").click();
  await page.getByTestId("rate-text-toggle").click();
  const next = page.getByTestId("next-level");
  const box = await next.boundingBox();
  expect(box).toBeTruthy();
  expect(box!.y + box!.height).toBeLessThanOrEqual(640);
  await expectClearOnBoard(page);
  await context.close();
});
