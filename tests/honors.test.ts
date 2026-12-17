import { afterEach, describe, expect, it, vi } from "vitest";
import { ACCESSORIES, isExclusive } from "../src/game/accessories.ts";
import { HONORS } from "../src/game/honors.ts";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function setup() {
  vi.resetModules();
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  });
  const storage = await import("../src/storage.ts");
  const honors = await import("../src/ranking/honors.ts");
  return { storage, honors };
}

const honor = HONORS[0]!;

describe("honors", () => {
  it("each honor gives an exclusive item that exists, and ids are unique", () => {
    for (const entry of HONORS) {
      expect(ACCESSORIES.some((item) => item.id === entry.accessory)).toBe(true);
      expect(isExclusive(entry.accessory)).toBe(true);
    }
    expect(new Set(HONORS.map((entry) => entry.id)).size).toBe(HONORS.length);
  });

  it("the gold crown can not be bought, even with points to spare", async () => {
    const { storage } = await setup();
    const save = storage.loadSave();
    save.wallet.points = 100_000;
    expect(storage.buyAccessory(save, "gold-crown")).toBe(false);
    expect(save.accessories.owned).not.toContain("gold-crown");
    expect(save.wallet.points).toBe(100_000);
  });

  it("gives the item once to the signed-in honored id, and leaves a notice to show", async () => {
    const { storage, honors } = await setup();
    const given = await honors.claimHonors(async () => honor.uid);
    expect(given?.id).toBe(honor.id);
    expect(storage.loadSave().accessories.owned).toEqual([honor.accessory]);
    expect(honors.pendingGift()?.id).toBe(honor.id);
    honors.giftSeen();
    // Next open, or a second tab: already there, no second notice.
    expect(await honors.claimHonors(async () => honor.uid)).toBeNull();
    expect(honors.pendingGift()).toBeNull();
    expect(storage.loadSave().accessories.owned).toEqual([honor.accessory]);
  });

  it("gives nothing to anyone else, offline, or before joining", async () => {
    const { storage, honors } = await setup();
    expect(await honors.claimHonors(async () => "someone-else")).toBeNull();
    expect(await honors.claimHonors(async () => null)).toBeNull();
    expect(await honors.claimHonors(async () => Promise.reject(new Error("offline")))).toBeNull();
    expect(storage.loadSave().accessories.owned).toEqual([]);
    expect(honors.pendingGift()).toBeNull();
  });

  it("does not change points or the ranking score", async () => {
    const { storage, honors } = await setup();
    const { collectedPoints } = await import("../src/ranking/score.ts");
    const before = collectedPoints(storage.loadSave());
    await honors.claimHonors(async () => honor.uid);
    expect(collectedPoints(storage.loadSave())).toBe(before);
  });
});
