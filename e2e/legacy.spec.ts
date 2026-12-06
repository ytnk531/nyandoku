import { readFileSync } from "node:fs";
import type { Puzzle } from "../src/game/types.ts";
import { expect, test } from "./fixture.ts";

type Meta = { id: string; difficulty: Puzzle["difficulty"]; level: number; size: number; hash: string };

const CATALOG = JSON.parse(readFileSync(new URL("../src/data/catalog-index.json", import.meta.url), "utf8")) as Meta[];
const LEGACY_MAP = JSON.parse(readFileSync(new URL("../src/data/legacy-map.json", import.meta.url), "utf8")) as Record<string, string>;
const legacy = JSON.parse(readFileSync(new URL("../src/data/legacy-puzzles.json", import.meta.url), "utf8")) as Puzzle[];
const LADDER = JSON.parse(readFileSync(new URL("../src/data/ladder.json", import.meta.url), "utf8")) as { id: string; chapter: string }[];

test("今の保存形式のクリアは新しい版を開いても残る", async ({ page }) => {
  const puzzle = CATALOG.find((item) => item.id === "normal-1");
  expect(puzzle).toBeTruthy();
  await page.addInitScript(
    (payload) => {
      localStorage.setItem("nyandoku-rules-seen", "1");
      localStorage.setItem("nyandoku-save-v2", payload);
    },
    JSON.stringify({
      version: 2,
      settings: {},
      lastPuzzleId: "normal-1",
      games: {},
      cleared: { "normal-1": { elapsedMs: 4200, hintsUsed: 1 } },
    }),
  );
  await page.goto("/");
  // The old save's clear carries over: home offers the next level, the list marks level 1.
  await expect(page.getByTestId("continue-level")).toHaveText("レベル 2・入門");
  await page.getByTestId("home-chapter-intro").click();
  await expect(page.getByTestId("level-normal-1")).toContainText("クリア済み");
  const stored = await page.evaluate(() => ({
    legacy: localStorage.getItem("nyandoku-save-v2"),
    current: localStorage.getItem("nyandoku-save-v3"),
  }));
  const legacy = JSON.parse(stored.legacy ?? "{}") as { version: number; cleared: Record<string, { elapsedMs: number }> };
  expect(legacy.version).toBe(2);
  expect(legacy.cleared["normal-1"]?.elapsedMs).toBe(4200);
  const current = JSON.parse(stored.current ?? "{}") as { schemaVersion: number; progress: { cleared: Record<string, { bestMs?: number }> }; wallet: { points: number } };
  expect(current.schemaVersion).toBe(4);
  expect(current.progress.cleared[puzzle!.hash]?.bestMs).toBe(4200);
  expect(current.wallet.points).toBeGreaterThan(0);
});

test("指紋が残っている古いクリアだけを引き継ぐ", async ({ page }) => {
  const old = legacy.find((puzzle) => LEGACY_MAP[puzzle.id]);
  const dropped = legacy.find((puzzle) => !LEGACY_MAP[puzzle.id]);
  expect(dropped).toBeTruthy();
  const hash = old ? LEGACY_MAP[old.id] : undefined;
  const meta = hash ? CATALOG.find((item) => item.hash === hash) : undefined;
  await page.addInitScript(
    (payload) => {
      localStorage.setItem("nyandoku-rules-seen", "1");
      localStorage.setItem("nyandoku-save-v2", payload);
    },
    JSON.stringify({
      version: 1,
      settings: {},
      lastPuzzleId: old?.id ?? null,
      games: {},
      cleared: {
        ...(old ? { [old.id]: { elapsedMs: 4200, hintsUsed: 1 } } : {}),
        [dropped!.id]: { elapsedMs: 1000, hintsUsed: 0 },
      },
    }),
  );
  await page.goto("/");
  await expect(page.getByTestId("home-screen")).toBeVisible();
  const stored = await page.evaluate(() => ({
    legacy: localStorage.getItem("nyandoku-save-v2"),
    current: localStorage.getItem("nyandoku-save-v3"),
  }));
  const backup = JSON.parse(stored.legacy ?? "{}") as { version: number; cleared: Record<string, { elapsedMs: number }> };
  expect(backup.version).toBe(1);
  expect(backup.cleared[dropped!.id]?.elapsedMs).toBe(1000);
  const current = JSON.parse(stored.current ?? "{}") as {
    schemaVersion: number;
    progress: { cleared: Record<string, { bestMs?: number }> };
    lastPuzzleId: string | null;
  };
  expect(current.schemaVersion).toBe(4);
  expect(Object.values(current.progress.cleared).some((record) => record.bestMs === 1000)).toBe(false);
  if (meta) {
    expect(current.progress.cleared[meta.hash]?.bestMs).toBe(4200);
    expect(current.lastPuzzleId).toBe(meta.id);
    await page.getByTestId(`home-chapter-${LADDER.find((entry) => entry.id === meta.id)!.chapter}`).click();
    await expect(page.getByTestId(`level-${meta.id}`)).toContainText("クリア済み");
  } else {
    expect(current.progress.cleared).toEqual({});
  }
});

test("3パックの頃の保存を開いても、クリア・ポイント・ねこ・途中の盤面が残り、遊べた問題も開いたまま", async ({ page }) => {
  const hashOf = (id: string) => CATALOG.find((item) => item.id === id)!.hash;
  const clears = Array.from({ length: 12 }, (_, index) => `normal-${index + 1}`);
  const cleared = Object.fromEntries(clears.map((id) => [hashOf(id), { firstClearedAt: "2026-12-05T00:00:00.000Z", bestMs: 42_000 }]));
  await page.addInitScript(
    (payload) => {
      localStorage.setItem("nyandoku-rules-seen", "1");
      localStorage.setItem("nyandoku-notes-seen", "2026-12-06-color-shapes");
      localStorage.setItem("nyandoku-techniques-seen", JSON.stringify(["lock", "attack", "count-2", "count-n"]));
      if (!localStorage.getItem("nyandoku-save-v3")) localStorage.setItem("nyandoku-save-v3", payload);
    },
    JSON.stringify({
      schemaVersion: 4,
      createdAt: "2026-12-05T00:00:00.000Z",
      updatedAt: "2026-12-05T00:00:00.000Z",
      progress: { cleared, unlockFloor: {}, packConverted: true, packVersion: 3, lastPlayed: { normal: "normal-13" } },
      wallet: { points: 777, earnedLog: [] },
      avatars: { owned: ["hachiware", "mike"], selected: "mike" },
      accessories: { owned: [], equipped: {} },
      ratings: {},
      feedback: { installId: "keep", outbox: [] },
      settings: {},
      lastPuzzleId: "normal-13",
      games: { "normal-13": { puzzleId: "normal-13", user: [], history: [], elapsedMs: 9000, timerActive: false, hintsUsed: 0, mistakes: 0, lives: 3, hash: hashOf("normal-13") } },
    }),
  );
  await page.goto("/");
  await expect(page.getByTestId("paw-points")).toHaveText("777");
  await expect(page.getByTestId("continue")).toContainText("つづきから");
  const step13 = LADDER.findIndex((entry) => entry.id === "normal-13") + 1;
  await expect(page.getByTestId("continue-level")).toHaveText(`レベル ${step13}・攻撃`);
  await expect(page.getByTestId("chapter-progress-intro")).toHaveText("5/10");

  // The old rule had normal 1–20 open after 12 clears: all of them stay open on the ladder.
  await page.getByTestId("home-chapter-attack").click();
  await expect(page.getByTestId("level-normal-12")).toContainText("クリア済み");
  await page.getByTestId("chapter-pair").click();
  await expect(page.getByTestId("level-normal-20")).toHaveAttribute("data-locked", "false");
  await page.getByTestId("level-normal-20").click();
  await expect(page.getByTestId("board")).toBeVisible();

  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("nyandoku-save-v3") ?? "{}"));
  expect(stored.progress.packVersion).toBe(4);
  expect(stored.progress.cleared[hashOf("normal-1")].bestMs).toBe(42_000);
  expect(stored.avatars.selected).toBe("mike");
  expect(stored.games["normal-13"].elapsedMs).toBe(9000);
});
