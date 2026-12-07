import { describe, expect, it } from "vitest";
import { CAT_SPRITES } from "../src/components/cat-sprites.ts";
import { ACCESSORIES } from "../src/game/accessories.ts";
import { CATS } from "../src/game/avatars.ts";
import { OVERFLOW, accessoryFit, anchorsFor, missingAnchors, placeAccessory } from "../src/game/placement.ts";

/** Geometry is checked in sprite pixels. A few pixels is the slack. What the art covers is in accessory-fit.test.ts. */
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

  it("pins each item to its anchor at full size, within the room around the sprite", () => {
    const slack = (SLACK_PX / SPRITE) * 100;
    const room = OVERFLOW * 100;
    for (const cat of CATS) {
      for (const sprite of CAT_SPRITES) {
        const anchors = anchorsFor(cat.id, sprite)!;
        for (const item of ACCESSORIES) {
          const box = placeAccessory(item.id, cat.id, sprite);
          const label = `${cat.id} ${sprite} ${item.id}`;
          expect(box, label).not.toBeNull();
          expect(box!.x, label).toBeGreaterThanOrEqual(-room - 0.01);
          expect(box!.y, label).toBeGreaterThanOrEqual(-room - 0.01);
          expect(box!.x + box!.w, label).toBeLessThanOrEqual(100 + room + 0.01);
          expect(box!.y + box!.h, label).toBeLessThanOrEqual(100 + room + 0.01);
          const fit = accessoryFit(item.id)!;
          const point = fit.anchor === "headTop" ? anchors.headTop : fit.anchor === "eyeCenter" ? anchors.eyeCenter : anchors.neck;
          const span = fit.anchor === "headTop" ? anchors.headWidth : fit.anchor === "eyeCenter" ? anchors.eyeSpan : anchors.neckWidth;
          // A straw hat once shrank to three quarters to fit the cell; art is never squeezed now.
          expect(box!.w, label).toBeCloseTo(span * fit.widthScale * 100, 1);
          expect(Math.abs(box!.y + box!.h * fit.pin - (point.y + (fit.drop ?? 0) * span) * 100), label).toBeLessThanOrEqual(slack);
          expect(Math.abs(box!.x + box!.w / 2 - (point.x + (fit.shift ?? 0) * span) * 100), label).toBeLessThanOrEqual(slack);
        }
      }
    }
  });
});
