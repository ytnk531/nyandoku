import type { Page } from "@playwright/test";
import type { Difficulty } from "../src/game/types.ts";
import { expect, test } from "./fixture.ts";

/**
 * Layout guard: the play screen's stacked parts (にぼし → ルール → ネコの色 → 盤面のマス) must not
 * overlap each other (the cat row must not cover the first row of cells either) or run off the screen, at phone, tablet and desktop sizes.
 * Elements that position themselves (absolute / translate) are easy to break this way,
 * and pixel snapshots at one size don't catch it, so this checks boxes at many sizes.
 */
const VIEWPORTS = [
  { width: 360, height: 640 },
  { width: 375, height: 812 },
  { width: 412, height: 915 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
  { width: 1920, height: 1080 },
];
const DIFFICULTIES: Difficulty[] = ["normal", "hard", "ultra"];

type Box = { name: string; top: number; bottom: number; left: number; right: number };

async function boxes(page: Page): Promise<Box[]> {
  return page.evaluate(() => {
    const visible = (element: Element | null) => {
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0 || getComputedStyle(element).display === "none") return null;
      return rect;
    };
    const parts: Box[] = [];
    const add = (name: string, rect: DOMRect | null) => {
      if (rect) parts.push({ name, top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right });
    };
    add("lives", visible(document.querySelector("[data-testid='lives']")));
    add("rule-strip", visible(document.querySelector("[data-testid='rule-strip']")));
    const cats = [...document.querySelectorAll("[data-testid='progress'] [data-region]")].map(visible).filter((rect) => rect !== null);
    if (cats.length > 0) {
      add("region-cats", new DOMRect(
        Math.min(...cats.map((rect) => rect.left)),
        Math.min(...cats.map((rect) => rect.top)),
        Math.max(...cats.map((rect) => rect.right)) - Math.min(...cats.map((rect) => rect.left)),
        Math.max(...cats.map((rect) => rect.bottom)) - Math.min(...cats.map((rect) => rect.top)),
      ));
    }
    add("board", visible(document.querySelector("[data-testid='board']")));
    return parts;
  });
}

for (const viewport of VIEWPORTS) {
  test(`盤面まわりが重ならない ${viewport.width}×${viewport.height}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
    const page = await context.newPage();
    await page.addInitScript(() => {
      localStorage.setItem("nyandoku-rules-seen", "1");
      localStorage.setItem("nyandoku-notes-seen", "2026-12-06-teaching-hint");
      localStorage.setItem("nyandoku-techniques-seen", JSON.stringify(["lock", "attack", "count-2", "count-n"]));
    });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);

    for (const difficulty of DIFFICULTIES) {
      if (difficulty !== "normal") {
        await page.getByTestId("difficulty-menu").click();
        await page.getByTestId(`difficulty-option-${difficulty}`).click();
      }
      await expect(page.getByTestId("board")).toBeVisible();
      await expect(page.locator("[data-testid='progress'] [data-region]").first()).toBeVisible();

      const parts = await boxes(page);
      expect(parts.map((part) => part.name)).toEqual(expect.arrayContaining(["lives", "region-cats", "board"]));
      // Stacked top to bottom: each part ends at or above where the next one starts.
      for (let index = 1; index < parts.length; index += 1) {
        const above = parts[index - 1]!;
        const below = parts[index]!;
        expect(above.bottom, `${difficulty}: ${above.name} が ${below.name} に重なっている`).toBeLessThanOrEqual(below.top + 0.5);
      }
      for (const part of parts) {
        expect(part.left, `${difficulty}: ${part.name} が左にはみ出している`).toBeGreaterThanOrEqual(-0.5);
        expect(part.right, `${difficulty}: ${part.name} が右にはみ出している`).toBeLessThanOrEqual(viewport.width + 0.5);
      }
    }
    await context.close();
  });
}
