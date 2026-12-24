import type { Page } from "@playwright/test";
import { type Game, type Puzzle, solutionOf } from "../src/ura/base.ts";
import { centers, startState } from "../src/ura/state.ts";

/** 遊び方 opens by itself the first time a game is played. */
export async function closeGuide(page: Page) {
  const close = page.getByTestId("ura-guide-close");
  if (await close.isVisible()) await close.click();
}

/** Fills a ねこの裏口 board with its answer through the pointer and the on-screen keys. `part`: how much of it. */
export async function solveByTap(page: Page, game: Game, p: Puzzle, part = 1) {
  const board = page.getByTestId("ura-board");
  await board.waitFor();
  await closeGuide(page);
  const solution = solutionOf(game, p);
  const spots = centers(game, p);
  const start = startState(game, p);
  const place = async (cell: number) => {
    // Asked each time: the board moves when the line under it grows.
    return board.evaluate(
      (svg, [x, y]) => {
        const rect = svg.getBoundingClientRect();
        const view = (svg as unknown as SVGSVGElement).viewBox.baseVal;
        return { x: rect.left + ((x! - view.x) / view.width) * rect.width, y: rect.top + ((y! - view.y) / view.height) * rect.height };
      },
      [...spots[cell]!],
    );
  };
  if (game.kind === "rect") {
    for (const id of game.values(p).slice(0, Math.ceil(p.o!.length * part))) {
      const from = await place(solution.indexOf(id));
      const to = await place(solution.lastIndexOf(id));
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 3 });
      await page.mouse.up();
    }
    return;
  }
  const tap = async (cell: number, times = 1) => {
    const { x, y } = await place(cell);
    await page.mouse.move(x, y);
    for (let count = 0; count < times; count += 1) {
      await page.mouse.down();
      await page.mouse.up();
    }
  };
  let pen = game.pens?.[0]?.[0] ?? 1;
  const row = (cell: number) => Math.floor(cell / p.w);
  let todo = solution.flatMap((value, cell) => {
    if (start[cell]! >= 0) return [];
    if (game.kind === "mine") return value === 0 ? [cell] : [];
    return value === 0 && game.kind !== "cycle" ? [] : [cell];
  });
  if (game.kind === "path") todo.sort((a, b) => solution[a]! - solution[b]!);
  // A magnet goes in by its + end; a tank fills up to the cell tapped.
  if (game.id === "jishaku") todo = todo.filter((cell) => solution[cell] === 1);
  if (game.id === "suisou") todo = todo.filter((cell, at) => todo.findIndex((other) => p.r![other] === p.r![cell] && row(other) <= row(cell)) === at);
  for (const cell of todo.slice(0, Math.ceil(todo.length * part))) {
    const value = solution[cell]!;
    if (game.kind === "pad") {
      await tap(cell);
      await page.locator(`[data-value="${value}"]`).click();
    } else if (game.kind === "mine") {
      // Opening a 0 may have opened this one already.
      if (await board.evaluate((svg, at) => !svg.querySelector('[data-layer="marks"]')!.children[at]!.querySelector(".open"), cell)) await tap(cell, 2);
    } else if (game.kind === "place") await tap(cell, 2);
    else if (game.kind === "pen") {
      if (value !== pen) await page.locator(`[data-pen="${value}"]`).click();
      pen = value;
      await tap(cell);
    } else if (game.kind === "path") await tap(cell);
    else await tap(cell, game.values(p).indexOf(value) + 1);
  }
}
