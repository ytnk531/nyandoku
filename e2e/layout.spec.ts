import type { Page } from "@playwright/test";
import { expect, test } from "./fixture.ts";
import { skipIntros } from "./seen.ts";

/**
 * Layout guard: the play screen's stacked parts (ヘッダー → にぼし → ルール → 盤面のマス) must not
 * overlap each other or run off the screen, at phone, tablet and desktop sizes.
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
/** On a new save: 6×6, 8×8 and 11×11 boards from the first ten levels. */
const PLAY = ["normal-1", "hard-1", "hard-5"] as const;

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
    add("header", visible(document.querySelector("[data-testid='screen-header']")));
    add("lives", visible(document.querySelector("[data-testid='lives']")));
    add("rule-strip", visible(document.querySelector("[data-testid='rule-strip']")));
    add("board", visible(document.querySelector("[data-testid='board']")));
    return parts;
  });
}

for (const viewport of VIEWPORTS) {
  test(`盤面まわりが重ならない ${viewport.width}×${viewport.height}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
    const page = await context.newPage();
    await skipIntros(page);
    for (const id of PLAY) {
      await page.goto(`/#/play/${id}`);
      await page.evaluate(() => document.fonts.ready);
      await expect(page.getByTestId("board")).toBeVisible();

      const parts = await boxes(page);
      expect(parts.map((part) => part.name)).toEqual(expect.arrayContaining(["header", "lives", "board"]));
      await expectHeaderApart(page, viewport.width);
      // Stacked top to bottom: each part ends at or above where the next one starts.
      for (let index = 1; index < parts.length; index += 1) {
        const above = parts[index - 1]!;
        const below = parts[index]!;
        expect(above.bottom, `${id}: ${above.name} が ${below.name} に重なっている`).toBeLessThanOrEqual(below.top + 0.5);
      }
      for (const part of parts) {
        expect(part.left, `${id}: ${part.name} が左にはみ出している`).toBeGreaterThanOrEqual(-0.5);
        expect(part.right, `${id}: ${part.name} が右にはみ出している`).toBeLessThanOrEqual(viewport.width + 0.5);
      }
    }
    await context.close();
  });
}

/** The back button, the title and the right-hand button sit side by side, inside the screen. */
async function expectHeaderApart(page: Page, width: number) {
  const [back, title] = await Promise.all([page.getByTestId("back").boundingBox(), page.getByTestId("screen-title").boundingBox()]);
  expect(back && title).toBeTruthy();
  expect(back!.x).toBeGreaterThanOrEqual(-0.5);
  expect(back!.height).toBeGreaterThanOrEqual(44);
  expect(back!.x + back!.width, "戻るボタンが見出しに重なっている").toBeLessThanOrEqual(title!.x + 0.5);
  expect(title!.x + title!.width).toBeLessThanOrEqual(width + 0.5);
}

for (const viewport of VIEWPORTS) {
  test(`ホームとレベル一覧が画面に収まる ${viewport.width}×${viewport.height}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
    const page = await context.newPage();
    await skipIntros(page);
    await page.goto("/#/");
    await page.evaluate(() => document.fonts.ready);
    await expect(page.getByTestId("home-screen")).toBeVisible();
    for (const id of ["continue", "home-chapter-intro", "home-chapter-group", "cat-room-open", "rules", "techniques", "settings"]) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box, id).toBeTruthy();
      expect(box!.x, `${id} が左にはみ出している`).toBeGreaterThanOrEqual(-0.5);
      expect(box!.x + box!.width, `${id} が右にはみ出している`).toBeLessThanOrEqual(viewport.width + 0.5);
      expect(box!.height, `${id} が小さすぎる`).toBeGreaterThanOrEqual(44);
    }
    const bottom = await page.getByTestId("settings").boundingBox();
    expect(bottom!.y + bottom!.height, "ホームの下のボタンが画面外").toBeLessThanOrEqual(viewport.height + 0.5);

    await page.getByTestId("home-chapter-pair").click();
    await expect(page.getByTestId("levels-screen")).toBeVisible();
    await expectHeaderApart(page, viewport.width);
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(scroll).toBeLessThanOrEqual(1);

    await page.goto("/#/techniques");
    await expect(page.getByTestId("techniques-screen")).toBeVisible();
    await expectHeaderApart(page, viewport.width);
    const techniquesScroll = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(techniquesScroll, "手筋集が横にはみ出している").toBeLessThanOrEqual(1);
    await context.close();
  });
}

for (const viewport of VIEWPORTS) {
  test(`保存できない注意が出てもホームが画面に収まる ${viewport.width}×${viewport.height}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
    const page = await context.newPage();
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
    await page.evaluate(() => document.fonts.ready);
    const notice = await page.getByTestId("save-trouble").boundingBox();
    expect(notice, "保存できない注意が出ていない").toBeTruthy();
    expect(notice!.x + notice!.width).toBeLessThanOrEqual(viewport.width + 0.5);
    const bottom = await page.getByTestId("settings").boundingBox();
    expect(bottom!.y + bottom!.height, "ホームの下のボタンが画面外").toBeLessThanOrEqual(viewport.height + 0.5);
    await context.close();
  });
}
