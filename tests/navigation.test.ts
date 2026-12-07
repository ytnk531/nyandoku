import { describe, expect, it } from "vitest";
import { LADDER_METAS } from "../src/game/catalog.ts";
import { backTarget, HOME, parentOf, parseRoute, routeHash, sameRoute } from "../src/nav.ts";
import { continueTarget } from "../src/progress.ts";
import { emptySave, recordClear } from "../src/storage.ts";

describe("routes", () => {
  it("round-trips every screen through the URL hash", () => {
    for (const route of [HOME, { name: "techniques" }, { name: "levels", chapter: "group" }, { name: "play", id: "hard-12" }] as const) {
      expect(parseRoute(routeHash(route))).toEqual(route);
    }
  });

  it("sends unknown or old addresses home", () => {
    expect(parseRoute("")).toEqual(HOME);
    expect(parseRoute("#/levels/easy")).toEqual(HOME);
  });

  it("does not throw on a cut-off or mangled link", () => {
    // A link cut in the middle of %-escapes made decodeURIComponent throw, and the app crashed.
    expect(parseRoute("#/play/%E0%A4%A")).toEqual({ name: "play", id: "%E0%A4%A" });
    expect(parseRoute("#/play/normal-1%")).toEqual({ name: "play", id: "normal-1%" });
  });

  it("maps the old per-difficulty list addresses onto chapters", () => {
    expect(parseRoute("#/levels/normal")).toEqual({ name: "levels", chapter: "intro" });
    expect(parseRoute("#/levels/hard")).toEqual({ name: "levels", chapter: "pair" });
    expect(parseRoute("#/levels/ultra")).toEqual({ name: "levels", chapter: "group" });
    expect(parseRoute("#/debug/accessories")).toEqual(HOME);
  });

  it("goes up one level: play → its chapter's levels → home", () => {
    expect(parentOf({ name: "play", id: "hard-30" }, () => "pair")).toEqual({ name: "levels", chapter: "pair" });
    expect(parentOf({ name: "levels", chapter: "pair" }, () => null)).toEqual(HOME);
    expect(parentOf({ name: "techniques" }, () => null)).toEqual(HOME);
    expect(parentOf(HOME, () => null)).toBeNull();
  });

  it("returns to where the player came from, and to the parent after a reload", () => {
    const levels = { name: "levels", chapter: "intro" } as const;
    expect(backTarget(HOME, levels)).toEqual(HOME);
    expect(backTarget(null, levels)).toEqual(levels);
    expect(sameRoute(backTarget(levels, levels), levels)).toBe(true);
  });
});

describe("continue", () => {
  const now = "2026-12-06T00:00:00.000Z";

  it("starts a new player on level 1", () => {
    const target = continueTarget(emptySave(now));
    expect(target).toEqual({ meta: LADDER_METAS[0], fresh: true });
    expect(target?.meta.step).toBe(1);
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
    expect(continueTarget(save)?.meta.id).toBe(LADDER_METAS[1]!.id);
  });

  it("does not resume a puzzle taken off the ladder, and goes on up the ladder", () => {
    const save = emptySave(now);
    save.lastPuzzleId = "normal-3";
    recordClear(save, "normal-1", 1000, 0, 0);
    recordClear(save, "normal-2", 1000, 0, 0);
    expect(continueTarget(save)?.meta.id).toBe(LADDER_METAS[1]!.id);
    expect(save.wallet.points).toBeGreaterThan(0);
  });
});
