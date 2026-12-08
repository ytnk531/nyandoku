import { describe, expect, it } from "vitest";
import { CATALOG } from "../src/game/catalog.ts";
import { emptySave, recordClear, type SaveFile } from "../src/storage.ts";
import { decodeCloud, encodeCloud, forCloud, readCloud, reconcile } from "../src/sync/reconcile.ts";

const ids = CATALOG.slice(0, 4).map((meta) => meta.id);

function device(levels: number[], minute: number, installId: string): SaveFile {
  const save = emptySave(`2026-12-08T09:00:00.000Z`);
  save.feedback.installId = installId;
  for (const level of levels) recordClear(save, ids[level]!, 5000, 0, 0, `2026-12-08T10:0${minute}:00.000Z`);
  save.updatedAt = `2026-12-08T10:0${minute}:30.000Z`;
  return save;
}

describe("syncing with the cloud copy", () => {
  it("packs a save and reads it back", async () => {
    const save = device([0, 1], 1, "phone");
    const payload = await encodeCloud(save);
    expect(payload.startsWith("g1:")).toBe(true);
    expect(JSON.parse(await decodeCloud(payload))).toEqual(forCloud(save));
    expect((await readCloud(payload)).progress).toEqual(save.progress);
  });

  it("uploads this device's save when the cloud is empty", () => {
    const save = device([0], 1, "phone");
    expect(reconcile(save, null)).toEqual({ local: null, upload: save });
  });

  it("joins both ways and then has nothing left to do", () => {
    const phone = device([0, 1], 1, "phone");
    const pc = device([2], 2, "pc");
    const first = reconcile(phone, forCloud(pc));
    expect(first.local).not.toBeNull();
    expect(first.upload).not.toBeNull();
    expect(Object.keys(first.local!.progress.cleared)).toHaveLength(3);
    expect(first.local!.feedback.installId).toBe("phone");
    // The next sync, from the same device, finds the two equal.
    expect(reconcile(first.local!, forCloud(first.upload!))).toEqual({ local: null, upload: null });
    // The other device takes the joined save down and uploads nothing new.
    const second = reconcile(pc, forCloud(first.upload!));
    expect(second.upload).toBeNull();
    expect(Object.keys(second.local!.progress.cleared)).toHaveLength(3);
    expect(second.local!.feedback.installId).toBe("pc");
  });

  it("keeps this device's undo history for a board both sides have", () => {
    const phone = device([], 1, "phone");
    phone.games[ids[3]!] = { puzzleId: ids[3]!, user: ["cat", "empty"], history: [[{ index: 0, prev: "empty", next: "cat" }]], elapsedMs: 1, timerActive: false, hintsUsed: 0 };
    const cloud = forCloud(phone);
    const result = reconcile(phone, cloud);
    expect(result).toEqual({ local: null, upload: null });
  });
});
