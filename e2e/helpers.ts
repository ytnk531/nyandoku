import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { LOOP_FIRST_STEP, LOOP_NEW_FROM, loopIds } from "../src/game/loops.ts";
import type { Puzzle } from "../src/game/types.ts";

type Meta = { id: string; hash: string; size: number; difficulty: string; level: number };
/** 番外 boards (normal-201…) are listed in extra-index.json, as src/game/extra-index.ts reads it. */
const EXTRA_CODES = JSON.parse(readFileSync(new URL("../src/data/extra-index.json", import.meta.url), "utf8")) as string[];
const EXTRA_ENTRIES = EXTRA_CODES.map((code, position) => {
  const [size, difficulty, fun, hash] = code.split(".");
  const level = 201 + position;
  return { id: `normal-${level}`, level, size: Number(size), difficulty: Number(difficulty), fun: Number(fun), hash: hash || `normal-${level}` };
});
const EXTRA = EXTRA_ENTRIES.map((entry): Meta => ({ id: entry.id, hash: entry.hash, size: entry.size, difficulty: "normal", level: entry.level }));
const CATALOG = [...(JSON.parse(readFileSync(new URL("../src/data/catalog-index.json", import.meta.url), "utf8")) as Meta[]), ...EXTRA];
const TECHNIQUE = (JSON.parse(readFileSync(new URL("../src/data/ladder.json", import.meta.url), "utf8")) as { id: string; chapter: string }[]).map((entry) => entry.id);
/** As catalog.ts extraLadder: 番外 in id order up to レベル1000, then the 20-level rounds (loops.ts). */
const ROUNDS = loopIds(EXTRA_ENTRIES);
const PLAIN = EXTRA.filter((meta) => meta.level < LOOP_NEW_FROM).map((meta) => meta.id);
/** Puzzle ids in ladder order: index + 1 is the level number players see. */
export const LADDER = [...TECHNIQUE, ...(ROUNDS ? [...PLAIN.slice(0, LOOP_FIRST_STEP - 1 - TECHNIQUE.length), ...ROUNDS] : PLAIN)];

export function stepOf(id: string): number {
  const index = LADDER.indexOf(id);
  if (index < 0) throw new Error(`${id} is not on the ladder`);
  return index + 1;
}

export function hashOf(id: string): string {
  const meta = CATALOG.find((item) => item.id === id);
  if (!meta) throw new Error(`no puzzle ${id}`);
  return meta.hash;
}

/** The play screen's heading for a puzzle. */
export function levelTitle(puzzle: Pick<Puzzle, "id">): string {
  return `レベル ${stepOf(puzzle.id)}`;
}

/** Ids of the ladder steps before this puzzle that make it open and its clear open the next ten. */
export function priorIds(puzzle: Pick<Puzzle, "id">): string[] {
  const step = stepOf(puzzle.id);
  const needed = step % 10 === 0 ? step - 1 : Math.floor((step - 1) / 10) * 10;
  return LADDER.slice(0, Math.min(needed, step - 1));
}

/** A save in the current format: these puzzles cleared, already on the ladder. */
export function saveWith(clearedIds: string[], extra: Record<string, unknown> = {}): string {
  const cleared: Record<string, { firstClearedAt: string }> = {};
  for (const id of clearedIds) cleared[hashOf(id)] = { firstClearedAt: "2026-12-06T00:00:00.000Z" };
  return JSON.stringify({
    schemaVersion: 4,
    createdAt: "2026-12-06T00:00:00.000Z",
    updatedAt: "2026-12-06T00:00:00.000Z",
    progress: { cleared, unlockFloor: {}, packConverted: true, packVersion: 4, ladderFloor: 0, lastPlayed: {} },
    games: {},
    lastPuzzleId: null,
    ...extra,
  });
}

export async function openPuzzle(page: Page, puzzle: Puzzle) {
  await page.addInitScript(
    (payload) => {
      localStorage.setItem("nyandoku-rules-seen", "1");
      localStorage.setItem("nyandoku-save-v3", payload);
    },
    saveWith(priorIds(puzzle), { lastPuzzleId: puzzle.id }),
  );
  await page.goto(`/#/play/${puzzle.id}`);
  await expect(page.getByRole("heading", { name: levelTitle(puzzle), exact: true })).toBeVisible();
  await expect(page.getByTestId("board")).toBeVisible();
}

export async function touchTap(page: Page, testId: string, times: 1 | 2) {
  const cell = page.getByTestId(testId);
  await cell.scrollIntoViewIfNeeded();
  const box = await cell.boundingBox();
  if (!box) throw new Error(`${testId} has no box`);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.evaluate(
    ({ x, y, times }) => {
      const board = document.querySelector("[data-testid='board']");
      if (!board) throw new Error("no board");
      const fire = (type: string) => {
        board.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            composed: true,
            pointerId: 1,
            pointerType: "touch",
            isPrimary: true,
            clientX: x,
            clientY: y,
            button: 0,
            buttons: type === "pointerdown" ? 1 : 0,
          }),
        );
      };
      for (let count = 0; count < times; count += 1) {
        fire("pointerdown");
        fire("pointerup");
      }
    },
    { x, y, times },
  );
}

export async function placeSolution(page: Page, puzzle: Puzzle) {
  for (let row = 0; row < puzzle.size; row += 1) {
    const col = puzzle.solution[row]!;
    if (puzzle.givens.includes(row * puzzle.size + col)) continue;
    const id = `cell-${row}-${col}`;
    await touchTap(page, id, 2);
    await expect(page.getByTestId(id)).toHaveAttribute("data-state", "cat");
  }
}

export async function finishCelebration(page: Page) {
  const celebration = page.getByTestId("clear-celebration");
  const win = page.getByTestId("win-screen");
  await expect(celebration.or(win)).toBeVisible();
  // The celebration can end on its own while we click it (it detaches mid-click), so a
  // click that finds nothing is fine: the win screen check below is what matters.
  if (await celebration.isVisible()) await celebration.click({ timeout: 5_000 }).catch(() => undefined);
  await expect(win).toBeVisible();
}

export async function expectClearedAndNext(page: Page, puzzle: Puzzle) {
  await finishCelebration(page);
  await expect(page.getByRole("heading", { name: "クリア！" })).toBeVisible();
  const step = stepOf(puzzle.id);
  if (step >= LADDER.length) {
    await expect(page.getByText("現在遊べるレベルはすべてクリア済みです。")).toBeVisible();
    return;
  }
  await page.getByTestId("next-level").click();
  await expect(page.getByRole("heading", { name: `レベル ${step + 1}`, exact: true })).toBeVisible();
  await expect(page.getByTestId("board")).toBeVisible();
}

/** Paw points in the stored save (the play screen doesn't show them; home does). */
export async function storedPoints(page: Page): Promise<number> {
  return page.evaluate(() => (JSON.parse(localStorage.getItem("nyandoku-save-v3") ?? "{}") as { wallet?: { points?: number } }).wallet?.points ?? 0);
}

/** Turn off "自動で×" and "固定ネコのまわりに×" so a test sees only the cells it taps. */
export async function autoMarkOff(page: Page) {
  await settingsOff(page, [/自動で×/, /固定ネコのまわりに×/]);
}

/** Turn off "固定ネコのまわりに×" so an untouched board starts empty again. */
export async function givenMarksOff(page: Page) {
  await settingsOff(page, [/固定ネコのまわりに×/]);
}

async function settingsOff(page: Page, names: RegExp[]) {
  await page.getByRole("button", { name: "設定" }).click();
  for (const name of names) {
    const row = page.getByRole("button", { name });
    if ((await row.getAttribute("aria-pressed")) === "true") await row.click();
    await expect(row).toHaveAttribute("aria-pressed", "false");
  }
  await page.getByRole("button", { name: "とじる" }).click();
}
