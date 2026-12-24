import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { type Game, type Puzzle, solutionOf } from "../src/ura/base.ts";
import { GAMES } from "../src/ura/games.ts";
import { centers, lockedCells, startState } from "../src/ura/state.ts";
import { AXE_SOURCE, axeReport } from "./axe.ts";
import { expect, test } from "./fixture.ts";
import { layoutProblems } from "./layout-probe.ts";
import { skipIntros } from "./seen.ts";
import { solveByTap } from "./ura-solve.ts";

/** ねこの裏口 (/ura.html): 30 other logic puzzles behind the paw in にゃんどく's settings. */
const pack = (game: Game) => JSON.parse(readFileSync(new URL(`../src/ura/packs/${game.id}.json`, import.meta.url), "utf8")) as Puzzle[];
const shelf = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("nyandoku-ura-v1") ?? "{}") as { done?: Record<string, string>; boards?: Record<string, { s: string }> });

for (const game of GAMES) {
  test(`裏口 ${game.name} を指だけで解ける`, async ({ page }) => {
    const p = pack(game)[0]!;
    await page.goto(`/ura.html#/${game.id}/1`);
    await solveByTap(page, game, p);
    await expect(page.getByTestId("ura-cleared")).toBeVisible();
    expect((await shelf(page)).done?.[game.id]).toBe("1");
    await page.getByTestId("ura-next").click();
    await expect(page.getByTestId("ura-board")).toBeVisible();
    expect(page.url()).toContain(`#/${game.id}/2`);
    // The arrow goes to the room, not back through the boards. (Opened by address, so it moves forward.)
    await page.getByTestId("ura-back").click();
    await expect(page.locator(".numbers .done")).toHaveCount(1);
  });
}

test("設定の足あとから裏口へ入り、にゃんどくの記録に触れずに戻れる", async ({ page }) => {
  await skipIntros(page);
  await page.goto("/");
  await page.getByTestId("continue").click();
  await page.goto("/#/");
  const saves = () => page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([key]) => !key.includes("-ura-"))));
  await page.waitForTimeout(1500);
  const before = await saves();
  await page.getByTestId("settings").click();
  await page.getByTestId("ura-door").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("ねこの裏口");
  await expect(page.locator(".windows a")).toHaveCount(30);
  await page.getByTestId("ura-room-tento").click();
  await page.locator(".numbers a").first().click();
  await solveByTap(page, GAMES.find((game) => game.id === "tento")!, pack(GAMES.find((game) => game.id === "tento")!)[0]!);
  await expect(page.getByTestId("ura-cleared")).toBeVisible();
  expect(await saves()).toEqual(before);
  await page.getByTestId("ura-back").click();
  await page.getByTestId("ura-back").click();
  await expect(page.getByTestId("ura-room-tento")).toContainText("1/30");
  await page.getByRole("link", { name: "にゃんどくへもどる" }).click();
  await expect(page.getByTestId("home-screen")).toBeVisible();
});

test("続けて解いたあとの戻る矢印は、部屋へ一度で戻る。ブラウザの戻るは1画面ずつ", async ({ page }) => {
  const game = GAMES.find(({ id }) => id === "maru")!;
  await page.goto("/ura.html");
  await page.getByTestId("ura-room-maru").click();
  await page.locator(".numbers a").first().click();
  await solveByTap(page, game, pack(game)[0]!);
  await page.getByTestId("ura-next").click();
  await expect(page.locator("h1")).toContainText("やさしい 2");
  await page.goBack();
  await expect(page.locator("h1")).toContainText("やさしい 1");
  await page.goForward();
  await page.getByTestId("ura-back").click();
  await expect(page.locator(".numbers")).toHaveCount(3);
  await page.getByTestId("ura-back").click();
  await expect(page.locator(".windows")).toHaveCount(4);
});

test("とちゅうの盤が残り、2つのタブで解いた記録がどちらも残る", async ({ page, context }) => {
  const [a, b] = ["maru", "tento"].map((id) => GAMES.find((game) => game.id === id)!) as [Game, Game];
  await page.goto(`/ura.html#/${a.id}/1`);
  await expect(page.getByTestId("ura-board")).toBeVisible();
  const other = await context.newPage();
  await other.goto(`/ura.html#/${b.id}/1`);
  await solveByTap(other, b, pack(b)[0]!);
  await solveByTap(page, a, pack(a)[0]!);
  await expect(page.getByTestId("ura-cleared")).toBeVisible();
  expect((await shelf(page)).done).toEqual({ [a.id]: "1", [b.id]: "1" });

  // Half a board, then a reload.
  await page.goto(`/ura.html#/${a.id}/2`);
  const cell = startState(a, pack(a)[1]!).indexOf(-1);
  await page.getByTestId("ura-board").focus();
  await tapCell(page, a, pack(a)[1]!, cell);
  await page.locator('[data-value="1"]').click();
  await page.reload();
  await expect(page.locator(".board > .ink")).toHaveCount(1);
});

test("ヒントだけで、どの種類の盤も最後まで進める", async ({ page }) => {
  test.setTimeout(120_000);
  for (const game of GAMES) {
    // The last hard board: hints have to reach past plain deductions there.
    await page.goto(`/ura.html#/${game.id}/30`);
    await expect(page.getByTestId("ura-board")).toBeVisible();
    await page.evaluate(() => {
      const press = () => document.querySelector<HTMLButtonElement>('[data-testid="ura-hint"]')!.click();
      for (let step = 0; step < 900 && !document.querySelector('[data-testid="ura-cleared"]'); step += 1) press();
    });
    await expect(page.getByTestId("ura-cleared"), game.name).toBeVisible();
  }
});

test("まちがいを赤く示し、もどすで消せる", async ({ page }) => {
  const game = GAMES.find(({ id }) => id === "nanpure")!;
  const p = pack(game)[0]!;
  const cell = lockedCells(game, p, 36).indexOf(false);
  await page.goto("/ura.html#/nanpure/1");
  await tapCell(page, game, p, cell);
  await page.locator(`[data-value="${(solutionOf(game, p)[cell]! % 6) + 1}"]`).click();
  await page.getByRole("button", { name: "確かめる" }).click();
  await expect(page.getByTestId("ura-say")).toContainText("1か所");
  await page.getByRole("button", { name: "もどす" }).click();
  await page.getByRole("button", { name: "確かめる" }).click();
  await expect(page.getByTestId("ura-say")).toContainText("まちがいはありません");
});

test("キーボードだけで解ける", async ({ page }) => {
  const game = GAMES.find(({ id }) => id === "maru")!;
  const p = pack(game)[0]!;
  await page.goto("/ura.html#/maru/1");
  await page.getByTestId("ura-board").focus();
  for (let back = 0; back < 4; back += 1) await page.keyboard.press("ArrowLeft");
  for (let back = 0; back < 4; back += 1) await page.keyboard.press("ArrowUp");
  for (const [cell, value] of solutionOf(game, p).entries()) {
    if (!lockedCells(game, p, 16)[cell]) await page.keyboard.press(String(value));
    if (cell % 4 < 3) await page.keyboard.press("ArrowRight");
    else {
      for (let back = 0; back < 3; back += 1) await page.keyboard.press("ArrowLeft");
      await page.keyboard.press("ArrowDown");
    }
  }
  await expect(page.getByTestId("ura-cleared")).toBeVisible();
});

const SCREENS = ["#/", ...GAMES.flatMap((game) => [`#/${game.id}`, `#/${game.id}/21`])];
for (const [part, hashes] of [SCREENS.slice(0, 31), SCREENS.slice(31)].entries()) {
  test(`裏口の全画面で、重なり・はみ出し・アクセシビリティの違反が無い ${part + 1}`, async ({ page }) => {
    test.setTimeout(120_000);
    const found: string[] = [];
    await page.goto("/ura.html");
    await page.evaluate(AXE_SOURCE);
    for (const hash of hashes) {
      await page.evaluate((to) => {
        location.hash = to;
      }, hash);
      if (hash.split("/").length > 2) await expect(page.getByTestId("ura-board")).toBeVisible();
      for (const [width, height] of [[320, 568], [390, 844], [844, 390], [1280, 800]] as const) {
        await page.setViewportSize({ width, height });
        found.push(...(await layoutProblems(page)).map((line) => `${hash} ${width}×${height}: ${line}`));
      }
      found.push(...(await axeReport(page)).map((line) => `${hash}: ${line}`));
    }
    expect(found, found.join("\n")).toEqual([]);
  });
}

async function tapCell(page: Page, game: Game, p: Puzzle, cell: number) {
  const [x, y] = centers(game, p)[cell]!;
  const box = (await page.getByTestId("ura-board").boundingBox())!;
  const view = (await page.getByTestId("ura-board").getAttribute("viewBox"))!.split(" ").map(Number) as [number, number, number, number];
  await page.mouse.click(box.x + ((x - view[0]) / view[2]) * box.width, box.y + ((y - view[1]) / view[3]) * box.height);
}
