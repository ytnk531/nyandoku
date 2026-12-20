import { describe, expect, it } from "vitest";
import { CATALOG } from "../src/game/catalog.ts";
import { balance, mergeSaves } from "../src/merge-saves.ts";
import { buyAccessory, buyAvatar, emptySave, recordClear, recordDailyClear, openDaily, recordRating, selectAvatar, type SaveFile } from "../src/storage.ts";

const now = "2026-12-08T12:00:00.000Z";
const ids = CATALOG.slice(0, 6).map((meta) => meta.id);
const at = (minute: number) => `2026-12-08T10:${String(minute).padStart(2, "0")}:00.000Z`;

/** A save that cleared the given levels, one a minute from `start`. */
function played(levels: number[], start: number, made = at(0)): SaveFile {
  const save = emptySave(made);
  save.feedback.installId = `device-${start}`;
  levels.forEach((level, index) => recordClear(save, ids[level]!, 10000 + level, 0, 0, at(start + index)));
  save.updatedAt = at(start + levels.length);
  return save;
}

function phoneAndPc(): [SaveFile, SaveFile] {
  const phone = played([0, 1, 2], 1);
  phone.wallet.points += 100;
  buyAvatar(phone, "chatora");
  selectAvatar(phone, "chatora");
  phone.settings.sound = false;
  phone.updatedAt = at(10);
  const pc = played([2, 3, 4], 20);
  pc.wallet.points += 500;
  buyAccessory(pc, "collar-red-bell");
  pc.updatedAt = at(30);
  return [phone, pc];
}

/** The parts of a save that matter for equality, without the device's own id. */
function shape(save: SaveFile) {
  return { ...save, feedback: { ...save.feedback, installId: "" } };
}

describe("merging two saves of one player", () => {
  it("pays a level once when both devices cleared it with different treats left", () => {
    const careful = emptySave(at(0));
    const hasty = emptySave(at(0));
    const paidCareful = recordClear(careful, ids[0]!, 9000, 0, 0, at(2));
    const paidHasty = recordClear(hasty, ids[0]!, 8000, 0, 2, at(1));
    expect(paidCareful).toBeGreaterThan(paidHasty);
    const merged = mergeSaves(careful, hasty, now);
    expect(merged.wallet.earnedLog.filter((entry) => !entry.puzzleId.startsWith("adjust-"))).toHaveLength(1);
    // The earlier clear stands, as for every other entry; the later one does not add to it.
    expect(balance(merged)).toBe(paidHasty);
    expect(balance(mergeSaves(hasty, careful, now))).toBe(paidHasty);
  });

  it("keeps every clear, cat and accessory from both", () => {
    const [phone, pc] = phoneAndPc();
    const merged = mergeSaves(phone, pc, now);
    expect(Object.keys(merged.progress.cleared).sort()).toEqual(
      [0, 1, 2, 3, 4].map((level) => CATALOG.find((meta) => meta.id === ids[level])!.hash).sort(),
    );
    expect(merged.avatars.owned).toEqual(expect.arrayContaining(["hachiware", "chatora"]));
    expect(merged.accessories.owned).toEqual(["collar-red-bell"]);
  });

  it("pays each puzzle once and keeps points a save had outside its log", () => {
    const [phone, pc] = phoneAndPc();
    const merged = mergeSaves(phone, pc, now);
    // Level 2 was cleared on both: its points count once. The 500 given to the PC without a log entry stay.
    const award = (save: SaveFile, level: number) => save.wallet.earnedLog.find((entry) => entry.puzzleId === CATALOG.find((meta) => meta.id === ids[level])!.hash)?.points ?? 0;
    const expected = phone.wallet.points + pc.wallet.points - Math.min(award(phone, 2), award(pc, 2));
    expect(merged.wallet.points).toBe(expected);
    expect(balance(merged)).toBe(merged.wallet.points);
  });

  it("takes choices from the save played last", () => {
    const [phone, pc] = phoneAndPc();
    const merged = mergeSaves(phone, pc, now);
    expect(merged.updatedAt).toBe(pc.updatedAt);
    expect(merged.settings.sound).toBe(true);
    expect(merged.avatars.selected).toBe("hachiware");
    expect(merged.feedback.installId).toBe(phone.feedback.installId);
  });

  it("keeps the earliest clear time and the best time", () => {
    const [phone, pc] = phoneAndPc();
    const hash = CATALOG.find((meta) => meta.id === ids[2])!.hash;
    phone.progress.cleared[hash]!.bestMs = 9000;
    const merged = mergeSaves(phone, pc, now);
    expect(merged.progress.cleared[hash]?.firstClearedAt).toBe(phone.progress.cleared[hash]?.firstClearedAt);
    expect(merged.progress.cleared[hash]?.bestMs).toBe(9000);
  });

  it("gives the same save whichever comes first", () => {
    const [phone, pc] = phoneAndPc();
    expect(shape(mergeSaves(phone, pc, now))).toEqual(shape(mergeSaves(pc, phone, now)));
  });

  it("changes nothing when merged again with either side", () => {
    const [phone, pc] = phoneAndPc();
    const merged = mergeSaves(phone, pc, now);
    expect(mergeSaves(merged, pc, "2026-12-09T00:00:00.000Z")).toEqual(merged);
    expect(shape(mergeSaves(phone, merged, "2026-12-09T00:00:00.000Z"))).toEqual(shape(merged));
    expect(mergeSaves(merged, merged, "2026-12-09T00:00:00.000Z")).toEqual(merged);
  });

  it("ends in the same save whatever order three devices sync in", () => {
    const [phone, pc] = phoneAndPc();
    const tablet = played([5], 40);
    const viaPhone = mergeSaves(mergeSaves(phone, pc, now), tablet, now);
    const viaTablet = mergeSaves(mergeSaves(tablet, pc, now), phone, now);
    expect(shape(viaPhone)).toEqual(shape(viaTablet));
  });

  it("never goes below zero when both devices spent the same points", () => {
    const a = played([0], 1);
    const b = played([0], 1);
    b.feedback.installId = "other";
    a.wallet.points = 80;
    b.wallet.points = 80;
    a.wallet.earnedLog = [{ puzzleId: "x", points: 80, at: at(1) }];
    b.wallet.earnedLog = [{ puzzleId: "x", points: 80, at: at(1) }];
    buyAvatar(a, "chatora");
    buyAccessory(b, "collar-red-bell");
    const merged = mergeSaves(a, b, now);
    expect(merged.avatars.owned).toContain("chatora");
    expect(merged.accessories.owned).toContain("collar-red-bell");
    expect(merged.wallet.points).toBe(0);
  });

  it("keeps the newer rating and the cleared daily", () => {
    const [phone, pc] = phoneAndPc();
    recordRating(phone, ids[0]!, { rating: "bad", reasons: [], text: "", solveMs: null, mistakes: null }, at(5));
    recordRating(pc, ids[0]!, { rating: "good", reasons: [], text: "", solveMs: null, mistakes: null }, at(25));
    openDaily(phone, "2026-12-08", ids[0]!);
    recordDailyClear(phone, "2026-12-08", 3000, 0, at(6));
    openDaily(pc, "2026-12-08", ids[0]!);
    const merged = mergeSaves(phone, pc, now);
    const hash = CATALOG.find((meta) => meta.id === ids[0])!.hash;
    expect(merged.ratings[hash]?.rating).toBe("good");
    expect(merged.daily["2026-12-08"]?.clearedAt).toBe(at(6));
  });
});
