import { describe, expect, it } from "vitest";
import { DOUBLE_TAP_MS, livesIn, mistakesIn, settleTap, STARTING_LIVES, tapResult, type TapCount } from "../src/game/tap.ts";
import type { CellUser } from "../src/game/types.ts";

const TABLE: Array<[CellUser, CellUser, CellUser]> = [
  ["empty", "mark", "cat"],
  ["mark", "empty", "cat"],
  ["cat", "mark", "empty"],
];

describe("tap table", () => {
  it("keeps the double-tap window at 300ms", () => {
    expect(DOUBLE_TAP_MS).toBe(300);
  });

  it.each(TABLE)("%s becomes %s on one tap and %s on two taps", (before, once, twice) => {
    expect(tapResult(before, 1)).toBe(once);
    expect(tapResult(before, 2)).toBe(twice);
  });

  it("reads the double tap from the cell before the first tap", () => {
    const before: CellUser = "empty";
    const shown = tapResult(before, 1);
    expect(shown).toBe("mark");
    expect(tapResult(before, 2)).toBe("cat");
  });
});

describe("lives", () => {
  const counts: TapCount[] = [1, 2];

  it("starts at 3", () => {
    expect(STARTING_LIVES).toBe(3);
  });

  it.each(counts)("a mark from %s taps does not spend a life", (taps) => {
    for (const before of ["empty", "mark", "cat"] as const) {
      const placed = tapResult(before, taps);
      if (placed === "cat") continue;
      expect(settleTap(before, taps, 3, true)).toEqual({ cell: placed, lives: 3, lostLife: false });
    }
  });

  it("a wrong cat becomes a mark and spends one life", () => {
    expect(settleTap("empty", 2, 3, true)).toEqual({ cell: "mark", lives: 2, lostLife: true });
    expect(settleTap("mark", 2, 2, true)).toEqual({ cell: "mark", lives: 1, lostLife: true });
    expect(settleTap("empty", 2, 1, true)).toEqual({ cell: "mark", lives: 0, lostLife: true });
  });

  it("a right cat stays and keeps every life", () => {
    expect(settleTap("empty", 2, 3, false)).toEqual({ cell: "cat", lives: 3, lostLife: false });
    expect(settleTap("mark", 2, 3, false)).toEqual({ cell: "cat", lives: 3, lostLife: false });
  });

  it("keeps a saved life count and reads old mistakes once", () => {
    expect(livesIn({ lives: 1 })).toBe(1);
    expect(livesIn({ mistakes: 2 })).toBe(1);
    expect(livesIn({})).toBe(3);
  });

  it("leaves the spent life in place when the cell is undone", () => {
    const before: CellUser = "empty";
    const settled = settleTap(before, 2, 3, true);
    const undone = before;
    expect(undone).toBe("empty");
    expect(settled.lives).toBe(2);
  });
});

describe("mistakes after a continue", () => {
  it("keeps counting mistakes when lives came back", () => {
    expect(mistakesIn({ lives: 3, mistakes: 3 })).toBe(3);
    expect(mistakesIn({ lives: 1, mistakes: 4 })).toBe(4);
  });

  it("falls back to lost lives for old saves", () => {
    expect(mistakesIn({ lives: 1 })).toBe(2);
    expect(mistakesIn({ mistakes: 1 })).toBe(1);
    expect(mistakesIn({})).toBe(0);
  });
});
