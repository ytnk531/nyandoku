import { describe, expect, it } from "vitest";
import type { PuzzleMeta } from "../src/game/catalog.ts";
import { switchChoice } from "../src/game/switch-target.ts";

function metas(count: number): PuzzleMeta[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `hard-${index + 1}`,
    difficulty: "hard" as const,
    level: index + 1,
    size: 9,
    hash: `h${index + 1}`,
    step: index + 1,
    chapter: "pair" as const,
  }));
}

describe("switchChoice", () => {
  const pack = metas(50);

  it("opens the first uncleared puzzle and shows progress", () => {
    const cleared = new Set(["hard-1", "hard-2"]);
    const choice = switchChoice({ metas: pack, clearedIds: cleared, openSteps: 10, lastPlayedId: "hard-2" });
    expect(choice).toMatchObject({ id: "hard-3", locked: false, cleared: 2, total: 50, reason: null });
  });

  it("returns the last played puzzle when every level is cleared", () => {
    const cleared = new Set(pack.map((meta) => meta.id));
    const choice = switchChoice({ metas: pack, clearedIds: cleared, openSteps: 50, lastPlayedId: "hard-12" });
    expect(choice.id).toBe("hard-12");
    expect(choice.cleared).toBe(50);
  });

  it("locks a chapter that is not open yet", () => {
    const choice = switchChoice({ metas: pack, clearedIds: new Set(), openSteps: 0, lastPlayedId: null });
    expect(choice.locked).toBe(true);
    expect(choice.id).toBeNull();
    expect(choice.reason).toContain("ロック");
  });

  it("locks when the next puzzle is past the open levels", () => {
    const cleared = new Set(pack.slice(0, 10).map((meta) => meta.id));
    const choice = switchChoice({ metas: pack, clearedIds: cleared, openSteps: 10, lastPlayedId: "hard-10" });
    expect(choice.locked).toBe(true);
    expect(choice.reason).toContain("レベル 11");
  });
});
