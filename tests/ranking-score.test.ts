import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATS } from "../src/game/avatars.ts";
import { LADDER_METAS } from "../src/game/catalog.ts";
import { dailyPoints } from "../src/game/daily.ts";
import { awardFor, CHAPTER_CLEAR_BONUS, treatBonus } from "../src/game/points.ts";
import {
  allowedPoints,
  CAP_FROM,
  collectedPoints,
  displayName,
  entryFor,
  MAX_CLEARS,
  MIN_WRITE_GAP_S,
  pointsCap,
  POINTS_BASE,
  POINTS_PER_DAY,
  RISE_BURST,
  RISE_PER_SECOND,
  tagFor,
  TAG_MAX,
} from "../src/ranking/score.ts";
import { buyAvatar, emptySave, recordClear } from "../src/storage.ts";

const rules = readFileSync(new URL("../firestore.rules", import.meta.url), "utf8");
const ranking = rules.slice(rules.indexOf("match /envs/{env}/ranking/{uid}"));
const DAY = 86_400_000;

describe("the ranking's numbers", () => {
  it("are the same in firestore.rules", () => {
    const from = new Date(CAP_FROM);
    expect(ranking).toContain(`return ${POINTS_BASE} + ((request.time - timestamp.date(${from.getUTCFullYear()}, ${from.getUTCMonth() + 1}, ${from.getUTCDate()})).seconds() / 86400) * ${POINTS_PER_DAY};`);
    expect(ranking).toContain(`request.resource.data.points <= resource.data.points + ${RISE_BURST} + since * ${RISE_PER_SECOND}`);
    expect(ranking).toContain(`since >= ${MIN_WRITE_GAP_S}`);
    expect(ranking).toContain(`next.tag >= 1 && next.tag <= ${TAG_MAX}`);
    expect(ranking).toContain(`next.clears <= ${MAX_CLEARS}`);
    expect(ranking).toContain(`next.cat in [${CATS.map((cat) => `'${cat.id}'`).join(", ")}]`);
  });

  it("leave room for the four technique chapters; a player deep in 番外 is held at the ceiling, not refused", () => {
    const climbing = LADDER_METAS.filter((meta) => meta.chapter !== "extra");
    const ladder = climbing.reduce((sum, meta) => sum + awardFor(meta, 0), 0) + Object.values(CHAPTER_CLEAR_BONUS).reduce((a, b) => a + b, 0) - CHAPTER_CLEAR_BONUS.extra;
    expect(ladder).toBeLessThan(POINTS_BASE);
    // The rules in the console cannot be raised without the owner; every write stays under them.
    const all = LADDER_METAS.reduce((sum, meta) => sum + awardFor(meta, 0), 0);
    expect(all).toBeGreaterThan(POINTS_BASE);
    expect(allowedPoints(all, CAP_FROM, null)).toBeLessThanOrEqual(POINTS_BASE);
  });

  it("raise the ceiling by a day of 今日の1問 per day", () => {
    expect(pointsCap(CAP_FROM)).toBe(POINTS_BASE);
    expect(pointsCap(CAP_FROM + 10 * DAY + 5)).toBe(POINTS_BASE + 10 * POINTS_PER_DAY);
    // The most a day of 今日の1問 pays (src/game/daily.ts dailyPoints with a 7-day streak, all treats left).
    expect(POINTS_PER_DAY).toBeGreaterThanOrEqual(dailyPoints(7) + treatBonus(0));
  });
});

describe("what a write sends", () => {
  const now = CAP_FROM + 30 * DAY;

  it("sends the save's points when the rules allow them", () => {
    expect(allowedPoints(800, now, null)).toBe(800);
    expect(allowedPoints(800, now, { points: 700, at: now - 3_600_000 })).toBe(800);
  });

  it("stays under the ceiling and under the rise the rules allow, with room for a fast clock", () => {
    expect(allowedPoints(999_999, now, null)).toBeLessThan(pointsCap(now));
    const climbed = allowedPoints(5000, now, { points: 100, at: now - 11 * 60_000 });
    expect(climbed).toBeGreaterThan(100);
    // The server, whose clock may be 10 minutes behind this device's, sees at least 60 s passed.
    expect(climbed).toBeLessThanOrEqual(100 + RISE_BURST + 60 * RISE_PER_SECOND);
  });

  it("can go down (a save put back from before an import)", () => {
    expect(allowedPoints(50, now, { points: 400, at: now - 60_000 })).toBe(50);
  });
});

describe("a player's entry", () => {
  it("counts points spent on cats as collected", () => {
    const save = emptySave("2026-12-08T00:00:00.000Z");
    save.wallet.points = 300;
    expect(collectedPoints(save)).toBe(300);
    expect(buyAvatar(save, "chatora")).toBe(true);
    expect(save.wallet.points).toBe(220);
    expect(collectedPoints(save)).toBe(300);
  });

  it("is named after the selected cat and a number from the id", () => {
    const save = emptySave("2026-12-08T00:00:00.000Z");
    const meta = LADDER_METAS[0]!;
    recordClear(save, meta.id, 5000, 0, 0, "2026-12-08T00:01:00.000Z");
    const entry = entryFor(save, "uid-abc");
    expect(entry).toMatchObject({ cat: "hachiware", clears: 1, tag: tagFor("uid-abc") });
    expect(displayName(entry)).toBe(`はちわれ${tagFor("uid-abc")}`);
    expect(entryFor({ ...save, avatars: { owned: ["hachiware"], selected: "nope" } }, "x").cat).toBe("hachiware");
  });

  it("gets a number from 1 to 999 that stays the same", () => {
    const tags = Array.from({ length: 2000 }, (_, index) => tagFor(`user-${index}`));
    expect(Math.min(...tags)).toBe(1);
    expect(Math.max(...tags)).toBeLessThanOrEqual(TAG_MAX);
    expect(new Set(tags).size).toBeGreaterThan(800);
    expect(tagFor("same")).toBe(tagFor("same"));
  });
});
