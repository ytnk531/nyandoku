import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dailyPoints, dailyPool, dailyPuzzle, dayKey, pickSource, previousDay, streak } from "../src/game/daily.ts";
import { summarizeHuman, traceHuman } from "../src/game/human.ts";
import { evaluateBoard, solutionIndexes } from "../src/game/rules.ts";
import { countSolutions } from "../src/game/solver.ts";
import type { Puzzle } from "../src/game/types.ts";
import { treatBonus } from "../src/game/points.ts";
import { emptySave, openDaily, recordDailyClear } from "../src/storage.ts";

const pack = JSON.parse(readFileSync(new URL("../src/data/puzzles-hard.json", import.meta.url), "utf8")) as Puzzle[];

describe("今日の1問", () => {
  it("turns and recolors a cleared level into a valid, unique board with the same technique", () => {
    for (const [i, source] of pack.slice(0, 12).entries()) {
      const day = `2026-12-${String(i + 1).padStart(2, "0")}`;
      const daily = dailyPuzzle(day, source);
      expect(daily.id).toBe(`daily-${day}`);
      expect(daily.regions).not.toEqual(source.regions);
      expect(evaluateBoard(daily, solutionIndexes(daily)).solved).toBe(true);
      for (const given of daily.givens) expect(solutionIndexes(daily)).toContain(given);
      expect(countSolutions(daily.size, daily.regions, daily.givens, 2).count).toBe(1);
      expect(summarizeHuman(traceHuman(daily)).hardest).toBe(summarizeHuman(traceHuman(source)).hardest);
    }
  });

  it("gives the same board all day", () => {
    expect(dailyPuzzle("2026-12-07", pack[3]!)).toEqual(dailyPuzzle("2026-12-07", pack[3]!));
    expect(pickSource("2026-12-07", ["a", "b", "c"])).toBe(pickSource("2026-12-07", ["a", "b", "c"]));
  });

  it("draws from the latest clears, or the first levels for a new player", () => {
    const cleared = Array.from({ length: 20 }, (_, i) => ({ id: `l${i + 1}`, step: i + 1 }));
    expect(dailyPool(cleared, ["f1"])).toEqual(cleared.slice(8).reverse().map((c) => c.id));
    expect(dailyPool(cleared.slice(0, 2), ["f1", "f2"])).toEqual(["f1", "f2"]);
  });

  it("counts a streak and keeps it open until today is played", () => {
    const days = { "2026-12-05": { source: "x", clearedAt: "t" }, "2026-12-06": { source: "x", clearedAt: "t" } };
    expect(streak(days, "2026-12-06")).toBe(2);
    expect(streak(days, "2026-12-07")).toBe(2);
    expect(streak(days, "2026-12-08")).toBe(0);
    expect(previousDay("2026-03-01")).toBe("2026-02-28");
    expect(dayKey(new Date(2026, 0, 5))).toBe("2026-01-05");
  });

  it("pays once a day, more with a streak, and never counts as a ladder clear", () => {
    const save = emptySave("2026-12-06T00:00:00.000Z");
    save.games["daily-2026-12-05"] = { puzzleId: "daily-2026-12-05", user: [], history: [], elapsedMs: 0, timerActive: false, hintsUsed: 0 };
    openDaily(save, "2026-12-06", "hard-3");
    expect(save.games["daily-2026-12-05"]).toBeUndefined();
    expect(recordDailyClear(save, "2026-12-06", 60000, 1)).toBe(dailyPoints(1) + treatBonus(1));
    expect(recordDailyClear(save, "2026-12-06", 50000, 0)).toBe(0);
    expect(save.progress.cleared).toEqual({});
    openDaily(save, "2026-12-07", "hard-3");
    expect(recordDailyClear(save, "2026-12-07", 60000, 3)).toBe(dailyPoints(2));
    expect(dailyPoints(2)).toBeGreaterThan(dailyPoints(1));
  });
});
