import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canReplace, nextIdleAt, presentMood, isNear, lookVector } from "../src/game/cat-mood.ts";
import { spriteForMood } from "../src/components/cat-sprites.ts";
import { CELEBRATION_MS, REDUCED_CELEBRATION_MS, celebrationMarks, cheerOrder, risingNotes } from "../src/game/celebrate.ts";
import { appEnvFrom, envBadge, storagePrefix } from "../src/env.ts";
import { commitNote, missingReleaseNotes, trailersOf } from "../src/release/gate.ts";
import { releaseNoteIds } from "../src/release/notes.ts";

describe("cat reactions", () => {
  it("keeps a fixed cat asleep unless the clear celebration smiles", () => {
    expect(presentMood({ given: true, oneLeft: true, celebrate: false, drowsy: true, now: 10, reaction: null }).mood).toBe("sleep");
    expect(presentMood({ given: true, oneLeft: false, celebrate: true, drowsy: false, now: 10, reaction: null }).mood).toBe("smile");
  });

  it("keeps the ordinary face when a rule is broken, and lets a short reaction play", () => {
    expect(presentMood({ given: false, oneLeft: true, celebrate: false, drowsy: true, now: 10, reaction: null }).mood).toBe("excited");
    const look = presentMood({
      given: false,
      oneLeft: true,
      celebrate: false,
      drowsy: false,
      now: 10,
      reaction: { mood: "look", lookX: 2, lookY: 0, until: 20 },
    });
    expect(look).toEqual({ mood: "look", lookX: 2, lookY: 0 });
  });

  it("picks one approved sprite per reaction", () => {
    expect(spriteForMood("calm")).toBe("normal");
    expect(spriteForMood("look")).toBe("normal");
    expect(spriteForMood("tilt")).toBe("normal");
    expect(spriteForMood("smile")).toBe("smile");
    expect(spriteForMood("excited")).toBe("smile");
    expect(spriteForMood("sleep")).toBe("sleep");
    expect(spriteForMood("worry")).toBe("worried");
    expect(spriteForMood("blink")).toBe("blink");
    expect(spriteForMood("drowsy")).toBe("blink");
    expect(spriteForMood("startle")).toBe("surprised");
  });

  it("lets a tap replace a weaker face, and keeps idle blinks from piling up", () => {
    const look = { mood: "look" as const, lookX: 1, lookY: 0, until: 100 };
    expect(canReplace(null, "blink", 0)).toBe(true);
    expect(canReplace(look, "blink", 50)).toBe(false);
    expect(canReplace(look, "startle", 50)).toBe(true);
    expect(canReplace({ mood: "startle", lookX: 0, lookY: 0, until: 100 }, "look", 50)).toBe(true);
    expect(canReplace(look, "blink", 100)).toBe(true);
    const first = nextIdleAt([0, 4, 8], 0, 0);
    const second = nextIdleAt([0, 4, 8], 0, (first?.at ?? 0) + 1);
    expect(first?.index).toBe(0);
    expect((second?.at ?? 0) - (first?.at ?? 0)).toBeGreaterThanOrEqual(900);
  });

  it("points the eyes toward another cell and only startles nearby cats", () => {
    const vector = lookVector(6, 0, 7);
    expect(vector.x).toBeGreaterThan(0);
    expect(vector.y).toBeGreaterThan(0);
    expect(isNear(6, 0, 7, 2)).toBe(true);
    expect(isNear(6, 0, 35, 2)).toBe(false);
  });
});

describe("clear celebration", () => {
  it("orders cats from the last one placed, and from the top left when there is no last move", () => {
    expect(cheerOrder(4, [0, 6, 9, 15], null)).toEqual([0, 6, 9, 15]);
    expect(cheerOrder(4, [0, 6, 9, 15], 15)[0]).toBe(15);
  });

  it("fits the full celebration into about two and a half seconds", () => {
    for (const count of [1, 6, 11]) {
      const marks = celebrationMarks(count, false);
      expect(marks.total).toBe(CELEBRATION_MS);
      expect(marks.total).toBeGreaterThanOrEqual(2000);
      expect(marks.total).toBeLessThanOrEqual(2500);
      expect(marks.titleAt).toBeGreaterThan(marks.burstAt);
      expect(marks.hops).toHaveLength(count);
    }
    expect(celebrationMarks(6, true).total).toBe(REDUCED_CELEBRATION_MS);
  });

  it("raises the pitch once per cat", () => {
    const notes = risingNotes(11);
    expect(notes).toHaveLength(11);
    for (let index = 1; index < notes.length; index += 1) expect(notes[index]).toBeGreaterThan(notes[index - 1] ?? 0);
  });
});

describe("release gate", () => {
  it("stops a big change that has no bundled note", () => {
    const message = "ねこを変える\n\nExperience-Change: yes\nRelease-Note: missing-note\n";
    expect(trailersOf(message)["experience-change"]).toBe("yes");
    const commit = commitNote("abc", message);
    expect(missingReleaseNotes([commit], ["2026-12-03-cats-and-clear"])).toHaveLength(1);
    expect(missingReleaseNotes([commitNote("def", "ただの修正")], ["2026-12-03-cats-and-clear"])).toEqual([]);
  });

  it("reads the release trailers when an attribution paragraph follows them", () => {
    const message = "画面を組み直す\n\n本文: ここは説明\nふつうの行\n\nExperience-Change: yes\nRelease-Note: some-note\n\nCo-Authored-By: Someone <a@example.com>\nClaude-Session: https://example.com/x\n";
    const commit = commitNote("abc", message);
    expect(commit.experience).toBe(true);
    expect(commit.note).toBe("some-note");
    expect(trailersOf(message)["本文"]).toBeUndefined();
  });

  it("ships every note file inside the app", () => {
    const files = readdirSync("docs/release-notes")
      .filter((name) => name.endsWith(".json"))
      .map((name) => name.replace(/\.json$/, ""))
      .sort();
    expect(releaseNoteIds().slice().sort()).toEqual(files);
  });

  it("keeps production saves on the original key", () => {
    expect(storagePrefix(appEnvFrom(undefined))).toBe("nyandoku");
    expect(storagePrefix(appEnvFrom("staging"))).toBe("nyandoku-stg");
    expect(storagePrefix(appEnvFrom("development"))).toBe("nyandoku-dev");
    expect(envBadge(appEnvFrom("production"))).toBeNull();
    expect(envBadge(appEnvFrom("staging"))).toBe("STG");
  });
});
