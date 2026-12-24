import type { Page } from "@playwright/test";
import { type Game, type Puzzle, solutionOf } from "../src/ura/base.ts";
import { centers, startState } from "../src/ura/state.ts";

/** Fills a ねこの裏口 board with its answer through the pointer and the on-screen keys. `part`: how much of it. */
export async function solveByTap(page: Page, game: Game, p: Puzzle, part = 1) {
  const board = page.getByTestId("ura-board");
  await board.waitFor();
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
  const todo = solution.flatMap((value, cell) => {
    if (start[cell]! >= 0) return [];
    if (game.kind === "mine") return value === 0 ? [cell] : [];
    return value === 0 && game.id !== "shirokuro" ? [] : [cell];
  });
  for (const cell of todo.slice(0, Math.ceil(todo.length * part))) {
    const value = solution[cell]!;
    // Opening a 0, or a magnet's other half, may have settled this cell already.
    const { x, y } = await place(cell);
    if (game.kind === "pad") {
      await page.mouse.click(x, y);
      await page.locator(`[data-value="${value}"]`).click();
    } else if (game.kind === "mine") {
      await page.mouse.click(x, y);
    } else {
      if (game.id === "jishaku" && [...p.r!].indexOf(p.r![cell]!) !== cell) continue;
      const times = game.values(p).indexOf(value) + 1;
      for (let tap = 0; tap < times; tap += 1) await page.mouse.click(x, y);
    }
  }
}
