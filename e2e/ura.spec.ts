import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { type Game, near8, type Puzzle, solutionOf, U } from "../src/ura/base.ts";
import { GAMES } from "../src/ura/games.ts";
import { GUIDES } from "../src/ura/guides.ts";
import { bridges } from "../src/ura/lines.ts";
import { centers, lockedCells, startState } from "../src/ura/state.ts";
import { AXE_SOURCE, axeReport } from "./axe.ts";
import { expect, test } from "./fixture.ts";
import { layoutProblems } from "./layout-probe.ts";
import { skipIntros } from "./seen.ts";
import { closeGuide, solveByTap } from "./ura-solve.ts";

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
    // The arrow goes to the room, not back through the boards. (Opened by address: the room was put behind it.)
    await closeGuide(page);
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
  await page.getByTestId("ura-leave").click();
  await expect(page.getByTestId("home-screen")).toBeAttached();
  // It stepped back rather than opening にゃんどく on top, so the phone's back doesn't return here.
  expect(await page.evaluate(() => history.state?.nyandoku)).toBe(2);
  await page.goBack();
  await expect(page).not.toHaveURL(/ura\.html/);
});

test("問題の番地で直接開いても、矢印でも端末の戻るでも、問題 → 部屋 → 裏口と戻れる", async ({ page }) => {
  for (const back of [() => page.getByTestId("ura-back").click(), () => page.goBack()]) {
    await page.goto("/");
    await page.goto("/ura.html#/maru/3");
    await expect(page.getByTestId("ura-board")).toBeVisible();
    await closeGuide(page);
    await back();
    await expect(page.locator(".numbers")).toHaveCount(3);
    await back();
    await expect(page.locator(".windows")).toHaveCount(4);
  }
  // Nothing of にゃんどく is behind this one: its arrow opens it in this page's place.
  await page.getByTestId("ura-leave").click();
  await expect(page.getByTestId("home-screen")).toBeAttached();
});

test("30種類どのゲームでも、問題から部屋、部屋から裏口へ、矢印でも端末の戻るでも戻れる", async ({ page }) => {
  await page.goto("/ura.html");
  for (const back of [() => page.getByTestId("ura-back").click(), () => page.goBack()]) {
    for (const game of GAMES) {
      await page.getByTestId(`ura-room-${game.id}`).click();
      await page.locator(".numbers a").first().click();
      await expect(page.getByTestId("ura-board"), game.name).toBeVisible();
      await closeGuide(page);
      await back();
      await expect(page.locator(".numbers"), `${game.name}の問題から部屋へ`).toHaveCount(3);
      await back();
      await expect(page.locator(".windows"), `${game.name}の部屋から裏口へ`).toHaveCount(4);
    }
  }
});

test("番地を打ちかえた画面でも、矢印は行ったり来たりしない", async ({ page }) => {
  await page.goto("/ura.html");
  await page.evaluate(() => { location.hash = "#/maru/3"; });
  await expect(page.getByTestId("ura-board")).toBeVisible();
  await closeGuide(page);
  await page.getByTestId("ura-back").click();
  await expect(page.locator(".numbers")).toHaveCount(3);
  await page.getByTestId("ura-back").click();
  await expect(page.locator(".windows")).toHaveCount(4);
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
  await tapCell(page, a, pack(a)[1]!, cell);
  await page.locator('[data-value="1"]').click();
  await page.reload();
  await expect(page.locator(".board [data-layer=marks] > g:not(.given) > .ink")).toHaveCount(1);
});

test("ヒントだけで、どの種類の盤も最後まで進める", async ({ page }) => {
  test.setTimeout(120_000);
  for (const game of GAMES) {
    // The last hard board: hints have to reach past plain deductions there.
    await page.goto(`/ura.html#/${game.id}/30`);
    await expect(page.getByTestId("ura-board")).toBeVisible();
    await closeGuide(page);
    await page.evaluate(() => {
      const press = () => document.querySelector<HTMLButtonElement>('[data-testid="ura-hint"]')!.click();
      for (let step = 0; step < 900 && !document.querySelector('[data-testid="ura-cleared"]'); step += 1) press();
    });
    await expect(page.getByTestId("ura-cleared"), game.name).toBeVisible();
  }
});

test("間違いを赤く示し、戻すで消せる", async ({ page }) => {
  const game = GAMES.find(({ id }) => id === "nanpure")!;
  const p = pack(game)[0]!;
  const cell = lockedCells(game, p, 36).indexOf(false);
  await page.goto("/ura.html#/nanpure/1");
  await expect(page.getByTestId("ura-board")).toBeVisible();
  await closeGuide(page);
  await tapCell(page, game, p, cell);
  await page.locator(`[data-value="${(solutionOf(game, p)[cell]! % 6) + 1}"]`).click();
  // A repeat in the row turns red by itself; any other mistake when asking for a hint.
  await page.getByTestId("ura-hint").click();
  await expect(page.getByTestId("ura-say")).toContainText("1か所");
  await expect(page.locator(".wrong")).toHaveCount(1);
  await page.getByTestId("ura-undo").click();
  await page.getByTestId("ura-hint").click();
  await expect(page.locator(".wrong")).toHaveCount(0);
  await expect(page.getByTestId("ura-say")).toContainText("注目");
});

test("キーボードだけで解ける", async ({ page }) => {
  const game = GAMES.find(({ id }) => id === "maru")!;
  const p = pack(game)[0]!;
  await page.goto("/ura.html#/maru/1");
  await expect(page.getByTestId("ura-board")).toBeVisible();
  await closeGuide(page);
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
      const game = hash.split("/").length > 2 ? GAMES.find(({ id }) => id === hash.split("/")[1]) : undefined;
      if (game) {
        await expect(page.getByTestId("ura-board")).toBeVisible();
        // 遊び方 opens by itself here: look at every page of it on the way.
        for (const [at] of GUIDES[game.id]!.pages.entries()) {
          for (const [width, height] of [[320, 568], [390, 844], [844, 390]] as const) {
            await page.setViewportSize({ width, height });
            const spill = await page.getByTestId("ura-guide").evaluate((box) => {
              const pics = box.querySelector(".guide-pics")!;
              const frame = pics.getBoundingClientRect();
              const out = [...pics.querySelectorAll("svg, figcaption")].filter((part) => {
                const rect = part.getBoundingClientRect();
                return rect.left < frame.left - 0.5 || rect.right > frame.right + 0.5 || rect.top < frame.top - 0.5 || rect.bottom > frame.bottom + 0.5;
              }).length;
              return `${out ? "図がはみ出す " : ""}${box.scrollHeight > box.clientHeight + 1 ? "縦に送らないと読めない" : ""}`;
            });
            if (spill) found.push(`${hash} 遊び方${at + 1} ${width}×${height}: ${spill}`);
          }
          if (at === 0) found.push(...(await axeReport(page)).map((line) => `${hash} 遊び方: ${line}`));
          await page.getByTestId("ura-guide-next").click();
        }
      }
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

/** What each game's own hand does. Points are given in cells, so (0.5, 0.5) is the middle of the first one. */
async function openBoard(page: Page, id: string, at: number) {
  await page.goto(`/ura.html#/${id}/${at}`);
  await expect(page.getByTestId("ura-board")).toBeVisible();
  await closeGuide(page);
  const p = pack(GAMES.find((game) => game.id === id)!)[at - 1]!;
  const spot = async (x: number, y: number): Promise<[number, number]> => {
    const box = (await page.getByTestId("ura-board").boundingBox())!;
    const view = (await page.getByTestId("ura-board").getAttribute("viewBox"))!.split(" ").map(Number) as [number, number, number, number];
    return [box.x + ((x * U - view[0]) / view[2]) * box.width, box.y + ((y * U - view[1]) / view[3]) * box.height];
  };
  const drag = async (...points: [number, number][]) => {
    await page.mouse.move(...(await spot(...points[0]!)));
    await page.mouse.down();
    for (const point of points.slice(1)) await page.mouse.move(...(await spot(...point)), { steps: 4 });
    await page.mouse.up();
  };
  const tap = async (cell: number, times = 1) => {
    const [x, y] = await spot((cell % p.w) + 0.5, Math.floor(cell / p.w) + 0.5);
    await page.mouse.move(x, y);
    for (let count = 0; count < times; count += 1) {
      await page.mouse.down();
      await page.mouse.up();
    }
  };
  const state = async () => (await shelf(page)).boards?.[`${id}-${at - 1}`]?.s ?? "";
  return { p, drag, tap, state };
}

/** The first closed mine and the first closed safe cell of a board. */
function minePair(p: Puzzle) {
  const start = startState(GAMES.find((game) => game.id === "jirai")!, p);
  const first = (char: string) => [...p.s].findIndex((now, cell) => now === char && start[cell]! < 0);
  return { start, mine: first("1"), safe: first("0") };
}

test("マインスイーパーは、1回タップでひらき、2回タップで旗。地雷をふんでも続けられる", async ({ page }) => {
  const { p, tap, state } = await openBoard(page, "jirai", 1);
  const { mine, safe } = minePair(p);
  const at = (cell: number) => async () => (await state())[cell];
  // Android's own pale blue flash stays off the board.
  await expect(page.getByTestId("ura-board")).toHaveCSS("-webkit-tap-highlight-color", "rgba(0, 0, 0, 0)");
  await tap(mine, 2);
  expect(await at(mine)()).toBe("1");
  await expect(page.locator(".tally-now")).toHaveText(/^旗 1 /);
  // A flag guards its cell from a single tap.
  await tap(mine);
  await expect(page.getByTestId("ura-say")).toContainText("旗のマスはひらきません");
  expect(await at(mine)()).toBe("1");
  await tap(mine, 2);
  expect(await at(mine)()).toBe(".");
  await tap(safe);
  await expect.poll(at(safe)).toBe("0");
  await page.getByTestId("ura-undo").click();
  expect(await at(safe)()).toBe(".");
  // A tap taken back before it opened anything opens nothing.
  await page.evaluate(() => {
    const undo = document.querySelector<HTMLElement>('[data-testid="ura-undo"]')!;
    document.querySelector('[data-testid="ura-board"]')!.addEventListener("pointerup", () => window.setTimeout(() => undo.click(), 20), { once: true });
  });
  await tap(mine);
  await page.waitForTimeout(400);
  expect(await at(mine)()).toBe(".");
  await tap(mine);
  await expect.poll(at(mine)).toBe("2");
  await expect(page.getByTestId("ura-say")).toContainText("地雷でした");
  await solveByTap(page, GAMES.find((game) => game.id === "jirai")!, p);
  await expect(page.getByTestId("ura-cleared")).toContainText("1回");
});

test("旗が数字の数だけ立てば、数字のタップでまわりがまとめてひらく", async ({ page }) => {
  const { p, tap, state } = await openBoard(page, "jirai", 1);
  const { start } = minePair(p);
  const near = near8(p.w, p.h);
  const cell = start.findIndex((value, at) => value === 0 && near[at]!.some((to) => p.s[to] === "1") && near[at]!.some((to) => p.s[to] === "0" && start[to]! < 0));
  for (const to of near[cell]!) if (p.s[to] === "1") await tap(to, 2);
  await tap(cell);
  const now = await state();
  for (const to of near[cell]!) expect(now[to]).toBe(p.s[to]);
});

test("マインスイーパーは、押して左へすべらせるとひらき、右へすべらせると旗にもできる。選んだ操作は残る", async ({ page }) => {
  const { p, drag, tap, state } = await openBoard(page, "jirai", 1);
  const { mine, safe } = minePair(p);
  const slide = (cell: number, by: number) => drag([(cell % p.w) + 0.5, Math.floor(cell / p.w) + 0.5], [(cell % p.w) + 0.5 + by, Math.floor(cell / p.w) + 0.5]);
  await page.getByTestId("ura-way-slide").click();
  await slide(mine, 0.6);
  expect((await state())[mine]).toBe("1");
  await slide(safe, -0.6);
  expect((await state())[safe]).toBe("0");
  // Let go without sliding: the two buttons wait for a tap, inside the screen.
  await tap(mine);
  const flag = page.getByRole("button", { name: "旗を外す" });
  await expect(flag).toBeInViewport({ ratio: 1 });
  // Above the finger, where the hand does not hide it.
  const under = (await page.locator('[data-layer="marks"] > g').nth(mine).boundingBox())!;
  const button = (await flag.boundingBox())!;
  expect(button.y + button.height).toBeLessThanOrEqual(under.y + under.height / 2);
  await flag.click();
  expect((await state())[mine]).toBe(".");
  await page.goto("/ura.html#/usotsuki/1");
  await expect(page.getByTestId("ura-board")).toBeVisible();
  await closeGuide(page);
  await expect(page.getByTestId("ura-way-slide")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("ura-way-tap").click();
  await page.reload();
  await expect(page.getByTestId("ura-way-tap")).toHaveAttribute("aria-pressed", "true");
});

test("星2つは、1回で×、2回で星、なぞると×が続く", async ({ page }) => {
  const { tap, drag, state } = await openBoard(page, "hoshi", 1);
  await tap(0);
  expect((await state())[0]).toBe("0");
  await page.waitForTimeout(350);
  await tap(0, 2);
  expect((await state())[0]).toBe("1");
  // Its neighbors get their faint × without being part of the player's own marks.
  await expect(page.locator(".ruled")).toHaveCount(3);
  await drag([4.5, 6.5], [7.5, 6.5]);
  expect((await state()).slice(52, 56)).toBe("0000");
  await page.getByTestId("ura-undo").click();
  expect((await state()).slice(52, 56)).toBe("....");
});

test("お絵かきは、なぞって一列にぬれ、もう一度なぞると消える", async ({ page }) => {
  const { drag, state } = await openBoard(page, "oekaki", 1);
  // The finger wanders off the row; the stroke does not.
  await drag([1.5, 0.5], [3.5, 0.8], [6.5, 1.4]);
  expect((await state()).slice(0, 20)).toBe(".111111.............");
  await drag([1.5, 0.5], [3.5, 0.5]);
  expect((await state()).slice(0, 10)).toBe("....111...");
  await page.getByRole("button", { name: "ぬらない" }).click();
  await drag([0.5, 0.5], [9.5, 0.5]);
  expect((await state()).slice(0, 10)).toBe("0000111000");
});

test("水そうは、指の高さまで水が入る", async ({ page }) => {
  const { p, drag, tap, state } = await openBoard(page, "suisou", 1);
  // The tallest tank, by the letter of its cells.
  const row = (cell: number) => Math.floor(cell / p.w);
  const tanks = [...new Set(p.r!)].map((letter) => [...p.r!].flatMap((char, cell) => (char === letter ? [cell] : [])));
  const tank = tanks.sort((a, b) => row(b.at(-1)!) - row(b[0]!) - (row(a.at(-1)!) - row(a[0]!)))[0]!;
  const low = tank.at(-1)!;
  const level = async (top: number) => {
    const now = await state();
    for (const cell of tank) expect(now[cell]).toBe(row(cell) >= top ? "1" : ".");
  };
  await drag([(low % p.w) + 0.5, row(low) + 0.5], [(low % p.w) + 0.5, row(tank[0]!) + 0.5]);
  await level(row(tank[0]!));
  await page.waitForTimeout(350);
  await tap(tank[0]!);
  await level(row(tank[0]!) + 1);
});

test("輪は点をなぞって引け、橋は島から島へすべらせてかかる", async ({ page }) => {
  const loop = await openBoard(page, "wakka", 1);
  await loop.drag([0, 0], [2, 0.1], [2.1, 1]);
  const lines = await loop.state();
  const flat = (loop.p.h + 1) * loop.p.w;
  expect(lines.slice(0, 3)).toBe("11.");
  expect(lines[flat + 2]).toBe("1");
  expect([...lines].filter((char) => char === "1")).toHaveLength(3);
  await loop.drag([0, 0], [2, 0]);
  expect([...(await loop.state())].filter((char) => char === "1")).toHaveLength(1);

  const sea = await openBoard(page, "hashi", 1);
  const [a, b] = bridges(sea.p).ends[0]!;
  const at = (island: number): [number, number] => [(sea.p.o![island]! % sea.p.w) + 0.5, Math.floor(sea.p.o![island]! / sea.p.w) + 0.5];
  await sea.drag(at(a), at(b));
  expect((await sea.state())[0]).toBe("1");
  await sea.drag(at(b), at(a));
  expect((await sea.state())[0]).toBe("2");
  await sea.drag(at(a), at(b));
  expect((await sea.state())[0]).toBe(".");
});

test("ひと筆書きは、数字からなぞると続きの数字が入り、戻ると消える", async ({ page }) => {
  const { p, drag, state } = await openBoard(page, "michi", 1);
  const answer = [...p.s].map((char) => parseInt(char, 36));
  // A printed number followed by two blanks along the road.
  const from = answer.findIndex((value, cell) => p.g![cell] === "1" && [1, 2].every((more) => p.g![answer.indexOf(value + more)] === "0"));
  const at = (more: number): [number, number] => [(answer.indexOf(answer[from]! + more) % p.w) + 0.5, Math.floor(answer.indexOf(answer[from]! + more) / p.w) + 0.5];
  await drag(at(0), at(1), at(2));
  let now = await state();
  for (const more of [1, 2]) expect(now[answer.indexOf(answer[from]! + more)]).toBe((answer[from]! + more).toString(36));
  await page.getByTestId("ura-undo").click();
  await drag(at(0), at(1), at(2), at(1));
  now = await state();
  expect(now[answer.indexOf(answer[from]! + 1)]).not.toBe(".");
  expect(now[answer.indexOf(answer[from]! + 2)]).toBe(".");
});

test("遊び方は、はじめての種類でだけ自動で開き、いつでも開き直せる", async ({ page }) => {
  await page.goto("/ura.html#/tento/1");
  const guide = page.getByTestId("ura-guide");
  await expect(guide).toBeVisible();
  await expect(guide.getByRole("heading")).toHaveText("木1本に、テント1つ");
  for (let turn = 0; turn < 5; turn += 1) await page.getByTestId("ura-guide-next").click();
  await expect(guide).toBeHidden();
  await page.reload();
  await expect(page.getByTestId("ura-board")).toBeVisible();
  await expect(guide).toBeHidden();
  await page.getByTestId("ura-guide-open").click();
  await expect(guide).toBeVisible();
});

test("リセットは確かめてから。やめれば盤はそのまま", async ({ page }) => {
  const { tap, state } = await openBoard(page, "hoshi", 1);
  await tap(0, 2);
  await page.getByTestId("ura-reset").click();
  await page.getByRole("button", { name: "やめる" }).click();
  expect((await state())[0]).toBe("1");
  await page.getByTestId("ura-reset").click();
  await page.getByTestId("ura-reset-yes").click();
  await expect(page.locator(".star")).toHaveCount(0);
});
