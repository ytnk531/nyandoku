import { describe, expect, it } from "vitest";
import { letterInk, REGION_PALETTE, regionLetter } from "../src/game/palette.ts";
import { migrateSave } from "../src/storage.ts";

describe("region letters", () => {
  it("gives each palette color its own letter, A to K", () => {
    const letters = REGION_PALETTE.map((paint) => regionLetter(paint.color));
    expect(letters).toEqual(["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K"]);
    expect(regionLetter("#000000")).toBe("");
  });

  it("draws the letter in whichever of black or white reads better, at least 3.9:1 on every color", () => {
    const lum = (hex: string) => {
      const c = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
    };
    for (const paint of REGION_PALETTE) {
      const ink = letterInk(paint.color);
      const [hi, lo] = [lum(ink), lum(paint.color)].sort((a, b) => b - a) as [number, number];
      expect((hi + 0.05) / (lo + 0.05), paint.name).toBeGreaterThanOrEqual(3.9);
    }
    expect(letterInk("#5c76b3")).toBe("#ffffff");
    expect(letterInk("#b0d995")).toBe("#1f1714");
  });

  it("is off in old saves and kept once turned on", () => {
    const old = migrateSave({ schemaVersion: 4, settings: { sound: false } } as never);
    expect(old.settings.regionLetters).toBe(false);
    expect(old.settings.sound).toBe(false);
    const on = migrateSave({ schemaVersion: 4, settings: { regionLetters: true } } as never);
    expect(on.settings.regionLetters).toBe(true);
  });
});
