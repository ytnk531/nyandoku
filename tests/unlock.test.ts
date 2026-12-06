import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { openLevelCount, unlockedCount } from "../src/game/catalog.ts";
import { unlockAllFrom } from "../src/env.ts";

describe("unlock all", () => {
  it("stays off unless the build flag is exactly 1", () => {
    expect(unlockAllFrom(undefined)).toBe(false);
    expect(unlockAllFrom("")).toBe(false);
    expect(unlockAllFrom("true")).toBe(false);
    expect(unlockAllFrom("1")).toBe(true);
  });

  it("keeps the production ladder and opens every level only when asked", () => {
    expect(unlockedCount(50, 0)).toBe(10);
    expect(openLevelCount(50, 0, false)).toBe(10);
    expect(openLevelCount(50, 9, false)).toBe(10);
    expect(openLevelCount(50, 10, false)).toBe(20);
    expect(openLevelCount(50, 7, false, 45)).toBe(45);
    expect(openLevelCount(50, 0, true)).toBe(50);
  });

  it("sets the flag on dev and staging builds only", () => {
    const scripts = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { scripts: Record<string, string> };
    expect(scripts.scripts.build).not.toContain("VITE_UNLOCK_ALL");
    expect(scripts.scripts["build:dev"]).toContain("VITE_UNLOCK_ALL=1");
    expect(scripts.scripts["build:stg"]).toContain("VITE_UNLOCK_ALL=1");
    expect(scripts.scripts["build:dev"]).toContain("VITE_NYANDOKU_ENV=development");
    expect(scripts.scripts["build:stg"]).toContain("VITE_NYANDOKU_ENV=staging");
  });
});

describe("clears to the next unlock", () => {
  it("counts down to the next 10 and stops when all are open", async () => {
    const { clearsToNextUnlock } = await import("../src/progress.ts");
    const { emptySave } = await import("../src/storage.ts");
    const { LADDER_METAS } = await import("../src/game/catalog.ts");
    const save = emptySave();
    expect(clearsToNextUnlock(save)).toBe(10);
    for (const meta of LADDER_METAS.slice(0, 7)) save.progress.cleared[meta.hash] = { firstClearedAt: "2026-12-06T00:00:00.000Z" };
    expect(clearsToNextUnlock(save)).toBe(3);
    save.progress.ladderFloor = LADDER_METAS.length;
    expect(clearsToNextUnlock(save)).toBeNull();
  });
});

describe("chapter standing", () => {
  it("counts the levels left in the puzzle's chapter, this clear included", async () => {
    const { chapterStanding } = await import("../src/progress.ts");
    const { emptySave } = await import("../src/storage.ts");
    const { metasForChapter } = await import("../src/game/catalog.ts");
    const intro = metasForChapter("intro");
    const save = emptySave();
    expect(chapterStanding(save, intro[0]!.id)).toEqual({ chapter: "intro", left: intro.length - 1, total: intro.length });
    for (const meta of intro.slice(0, -1)) save.progress.cleared[meta.hash] = { firstClearedAt: "2026-12-06T00:00:00.000Z" };
    expect(chapterStanding(save, intro.at(-1)!.id)?.left).toBe(0);
    expect(chapterStanding(save, "no-such-id")).toBeNull();
  });
});

describe("chapter clear bonus", () => {
  it("pays once per chapter", async () => {
    const { recordChapterClear, hasChapterBonus, emptySave } = await import("../src/storage.ts");
    const save = emptySave();
    expect(hasChapterBonus(save, "pair")).toBe(false);
    expect(recordChapterClear(save, "pair")).toBe(150);
    expect(recordChapterClear(save, "pair")).toBe(0);
    expect(save.wallet.points).toBe(150);
    expect(hasChapterBonus(save, "pair")).toBe(true);
    expect(hasChapterBonus(save, "intro")).toBe(false);
  });
});

describe("days away", () => {
  it("counts whole days since the newest clear", async () => {
    const { daysAway, emptySave } = await import("../src/storage.ts");
    const save = emptySave();
    const now = new Date("2026-12-10T12:00:00Z");
    expect(daysAway(save, now)).toBe(0);
    save.progress.cleared.a = { firstClearedAt: "2026-12-01T12:00:00Z" };
    save.daily["2026-12-06"] = { source: "normal-1", clearedAt: "2026-12-06T13:00:00Z" };
    expect(daysAway(save, now)).toBe(3);
  });
});
