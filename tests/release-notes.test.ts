import { describe, expect, it } from "vitest";
import { latestUnseen, noteToInterrupt, RELEASE_NOTES, type ReleaseNote } from "../src/release/notes.ts";

const note = (id: string, important = false): ReleaseNote => ({ id, date: "2026-12-08", title: id, body: [id], ...(important ? { important } : {}) });
const notes = [note("a"), note("b", true), note("c"), note("d")];

describe("release notes on screen", () => {
  it("shows only the newest unread note, not the backlog", () => {
    expect(latestUnseen(null, notes)?.id).toBe("d");
    expect(latestUnseen("a", notes)?.id).toBe("d");
    expect(latestUnseen("d", notes)).toBeNull();
    expect(latestUnseen("gone", notes)?.id).toBe("d");
  });

  it("opens by itself only for an unread important note", () => {
    expect(noteToInterrupt("a", notes)?.id).toBe("b");
    expect(noteToInterrupt("b", notes)).toBeNull();
    expect(noteToInterrupt(null, [note("x"), note("y")])).toBeNull();
    // Once the important one is closed, the newer small ones still wait on home.
    expect(latestUnseen("b", notes)?.id).toBe("d");
  });

  it("keeps every shipped note's important flag a boolean when present", () => {
    for (const shipped of RELEASE_NOTES) {
      if ("important" in shipped) expect(typeof shipped.important).toBe("boolean");
    }
  });
});
