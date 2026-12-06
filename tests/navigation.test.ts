import { describe, expect, it } from "vitest";
import { metasFor } from "../src/game/catalog.ts";
import { backTarget, HOME, parentOf, parseRoute, routeHash, sameRoute } from "../src/nav.ts";
import { continueTarget } from "../src/progress.ts";
import { emptySave, recordClear } from "../src/storage.ts";

describe("routes", () => {
  it("round-trips every screen through the URL hash", () => {
    for (const route of [HOME, { name: "techniques" }, { name: "levels", difficulty: "ultra" }, { name: "play", id: "hard-12" }] as const) {
      expect(parseRoute(routeHash(route))).toEqual(route);
    }
  });

  it("sends unknown or old addresses home", () => {
    expect(parseRoute("")).toEqual(HOME);
    expect(parseRoute("#/levels/easy")).toEqual(HOME);
    expect(parseRoute("#/debug/accessories")).toEqual(HOME);
  });

  it("goes up one level: play → its difficulty's levels → home", () => {
    expect(parentOf({ name: "play", id: "hard-3" }, () => "hard")).toEqual({ name: "levels", difficulty: "hard" });
    expect(parentOf({ name: "levels", difficulty: "hard" }, () => null)).toEqual(HOME);
    expect(parentOf({ name: "techniques" }, () => null)).toEqual(HOME);
    expect(parentOf(HOME, () => null)).toBeNull();
  });

  it("returns to where the player came from, and to the parent after a reload", () => {
    const levels = { name: "levels", difficulty: "normal" } as const;
    expect(backTarget(HOME, levels)).toEqual(HOME);
    expect(backTarget(null, levels)).toEqual(levels);
    expect(sameRoute(backTarget(levels, levels), levels)).toBe(true);
  });
});

describe("continue", () => {
  const now = "2026-12-06T00:00:00.000Z";

  it("starts a new player on normal level 1", () => {
    const target = continueTarget(emptySave(now));
    expect(target).toEqual({ meta: metasFor("normal")[0], fresh: true });
  });

  it("resumes the unfinished puzzle played last", () => {
    const save = emptySave(now);
    save.lastPuzzleId = "hard-1";
    expect(continueTarget(save)?.meta.id).toBe("hard-1");
    expect(continueTarget(save)?.fresh).toBe(false);
  });

  it("moves on to the next uncleared level once the last one is cleared", () => {
    const save = emptySave(now);
    save.lastPuzzleId = "normal-1";
    recordClear(save, "normal-1", 1000, 0, 0);
    expect(continueTarget(save)?.meta.id).toBe("normal-2");
  });
});
