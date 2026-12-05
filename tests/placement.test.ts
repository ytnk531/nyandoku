import { describe, expect, it } from "vitest";
import { CAT_SPRITES } from "../src/components/cat-sprites.ts";
import { ACCESSORIES } from "../src/game/accessories.ts";
import { CATS } from "../src/game/avatars.ts";
import { accessoryFit, anchorsFor, missingAnchors, placeAccessory } from "../src/game/placement.ts";

/** Geometry is checked in sprite pixels. A few pixels is the slack. */
const SPRITE = 128;
const SLACK_PX = 4;

describe("accessory anchors", () => {
  it("has an anchor for every cat and expression", () => {
    expect(missingAnchors()).toEqual([]);
    for (const cat of CATS) {
      for (const sprite of CAT_SPRITES) {
        expect(anchorsFor(cat.id, sprite), `${cat.id}:${sprite}`).not.toBeNull();
      }
    }
  });

  it("defines every accessory as an anchor, a point, and a width", () => {
    for (const item of ACCESSORIES) {
      const fit = accessoryFit(item.id);
      expect(fit, item.id).not.toBeNull();
      expect(fit!.widthScale).toBeGreaterThan(0);
      if (item.slot === "head") expect(fit!.anchor).toBe("headTop");
      if (item.slot === "face") expect(fit!.anchor).toBe("eyeCenter");
      if (item.slot === "neck") expect(fit!.anchor).toBe("neck");
    }
    expect(placeAccessory("not-real", "hachiware", "normal")).toBeNull();
  });

  it("pins each item to its anchor and keeps it inside the cell", () => {
    const slack = (SLACK_PX / SPRITE) * 100;
    for (const cat of CATS) {
      for (const sprite of CAT_SPRITES) {
        const anchors = anchorsFor(cat.id, sprite)!;
        for (const item of ACCESSORIES) {
          const box = placeAccessory(item.id, cat.id, sprite);
          const label = `${cat.id} ${sprite} ${item.id}`;
          expect(box, label).not.toBeNull();
          expect(box!.x, label).toBeGreaterThanOrEqual(-0.01);
          expect(box!.y, label).toBeGreaterThanOrEqual(-0.01);
          expect(box!.x + box!.w, label).toBeLessThanOrEqual(100.05);
          expect(box!.y + box!.h, label).toBeLessThanOrEqual(100.05);
          const fit = accessoryFit(item.id)!;
          if (fit.anchor === "headTop") {
            expect(Math.abs(box!.y + box!.h - anchors.headTop.y * 100), label).toBeLessThanOrEqual(slack);
          }
          if (fit.anchor === "eyeCenter") {
            expect(Math.abs(box!.x + box!.w / 2 - anchors.eyeCenter.x * 100), label).toBeLessThanOrEqual(slack);
            expect(Math.abs(box!.y + box!.h / 2 - anchors.eyeCenter.y * 100), label).toBeLessThanOrEqual(slack);
          }
          if (fit.anchor === "neck") {
            expect(Math.abs(box!.y - anchors.neck.y * 100), label).toBeLessThanOrEqual(slack);
            expect(box!.y, label).toBeGreaterThan(anchors.eyeCenter.y * 100 + (8 / SPRITE) * 100);
          }
        }
      }
    }
  });
});
