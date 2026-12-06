import { describe, expect, it } from "vitest";
import { addEvent, emptyLog, exportLog, MAX_ATTEMPTS, parseLog, type PuzzleRef } from "../src/playlog.ts";

const puzzle: PuzzleRef = { id: "hard-7", difficulty: "hard", level: 7, size: 9, stableId: "abc" };
const other: PuzzleRef = { ...puzzle, id: "hard-8", level: 8, stableId: "def" };

describe("play log", () => {
  it("keeps one attempt per puzzle until it ends, with times from its start", () => {
    const log = emptyLog();
    addEvent(log, puzzle, "o", 1000);
    addEvent(log, puzzle, "x", 1500, 3);
    addEvent(log, other, "o", 2000);
    addEvent(log, puzzle, "o", 3000);
    addEvent(log, puzzle, "c", 4200, 10);
    addEvent(log, puzzle, "w", 5000, undefined, 3900.4);
    expect(log.attempts).toHaveLength(2);
    const first = log.attempts[0]!;
    expect(first.events).toEqual([[0, "o"], [500, "x", 3], [2000, "o"], [3200, "c", 10], [4000, "w"]]);
    expect(first.outcome).toBe("clear");
    expect(first.clearMs).toBe(3900);
  });

  it("starts a new attempt after a reset or a game over", () => {
    const log = emptyLog();
    addEvent(log, puzzle, "c", 0, 1);
    addEvent(log, puzzle, "r", 10);
    addEvent(log, puzzle, "c", 20, 2);
    addEvent(log, puzzle, "g", 30);
    addEvent(log, puzzle, "o", 40);
    expect(log.attempts.map((attempt) => attempt.outcome)).toEqual(["reset", "over", undefined]);
  });

  it("puts a rating on the latest attempt even after the clear", () => {
    const log = emptyLog();
    addEvent(log, puzzle, "w", 0);
    addEvent(log, puzzle, "a", 100, "good");
    expect(log.attempts).toHaveLength(1);
    expect(log.attempts[0]!.events.at(-1)).toEqual([100, "a", "good"]);
  });

  it("drops the oldest attempts past the limit", () => {
    const log = emptyLog();
    for (let i = 0; i < MAX_ATTEMPTS + 5; i += 1) addEvent(log, puzzle, "r", i);
    expect(log.attempts).toHaveLength(MAX_ATTEMPTS);
    expect(log.attempts[0]!.t0).toBe(5);
  });

  it("reads back what it exports and survives broken text", () => {
    const log = emptyLog();
    addEvent(log, puzzle, "h", 0, 4);
    const file = JSON.parse(exportLog(log, new Date("2026-12-06T00:00:00Z")));
    expect(file.app).toBe("nyandoku-playlog");
    expect(file.attempts).toHaveLength(1);
    expect(parseLog(JSON.stringify(log)).attempts).toHaveLength(1);
    expect(parseLog("{broken").attempts).toHaveLength(0);
  });
});
