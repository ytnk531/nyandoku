/**
 * Every accessory on every cat and expression, checked in pixels.
 *
 * The anchors in cat-anchors.json and the fits in accessory-fit.json decide where art goes, so they can't also
 * be the judge: a collar once sat on the mouth while every anchor-based test passed. Here the cat's face is
 * read from the sprite itself (eyes from their catchlights, the nose and mouth from the pink nose, the chin and
 * skull from the outline), each accessory's real alpha is drawn where CatFace draws it, and the rules are about
 * what a player sees: nothing covers the mouth, hats and collars leave the eyes clear, glasses ring the eyes,
 * hats rest on the head, collars hang from the chin.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import { load, measure, pixel, spritePath, type Rgba } from "../scripts/extract-anchors.ts";
import { CAT_SPRITES, type CatSpriteName } from "../src/components/cat-sprites.ts";
import { ACCESSORIES } from "../src/game/accessories.ts";
import { CATS } from "../src/game/avatars.ts";
import { OVERFLOW, placeAccessory } from "../src/game/placement.ts";

const SIZE = 128;
/** Room drawn around the sprite, the same share CatFace's containers leave. */
const MARGIN = Math.ceil(OVERFLOW * SIZE);
const FRAME = SIZE + MARGIN * 2;
const SOLID = 64;

type Point = { x: number; y: number };
type Box = { left: number; top: number; right: number; bottom: number };
type Face = { eyes: [Point, Point]; eyeRadius: number; mouth: Box[]; chin: Point; skull: Point; sprite: Rgba };
type Mask = { alpha: Uint8Array; count: (box: Box) => number; covered: (x: number, y: number) => boolean; bounds: Box | null };

const faces = new Map<string, Face>();
const masks = new Map<string, Mask>();

beforeAll(async () => {
  for (const cat of CATS) {
    const open = await load(spritePath(cat.id, "normal"));
    const openEyes = measure(open);
    for (const sprite of CAT_SPRITES) {
      const image = await load(spritePath(cat.id, sprite));
      faces.set(`${cat.id}:${sprite}`, readFace(image, openEyes));
      for (const item of ACCESSORIES) masks.set(`${cat.id}:${sprite}:${item.id}`, await drawn(item.id, cat.id, sprite));
    }
  }
}, 60_000);

describe("accessories on every cat, read from the pixels", () => {
  it("finds a face in every sprite", () => {
    for (const [key, face] of faces) {
      expect(face.eyes[1].x - face.eyes[0].x, key).toBeGreaterThan(SIZE * 0.25);
      expect(face.mouth[0]!.top, key).toBeGreaterThan(face.eyes[0].y);
      expect(face.chin.y, key).toBeGreaterThan(face.mouth[1]!.bottom);
    }
  });

  it("never covers the nose or mouth", () => {
    const bad = each((face, mask) => face.mouth.reduce((sum, box) => sum + mask.count(box), 0) > 2);
    expect(bad).toEqual([]);
  });

  it("keeps hats, bows, and collars off the eyes", () => {
    const bad = each((face, mask, slot) => slot !== "face" && face.eyes.some((eye) => mask.count(around(eye, face.eyeRadius)) > 3));
    expect(bad).toEqual([]);
  });

  it("rings both eyes with the glasses and leaves the pupils clear", () => {
    const bad = each((face, mask, slot) => {
      if (slot !== "face") return false;
      return face.eyes.some((eye) => {
        if (mask.count(around(eye, 3)) > 0) return true;
        const reach = face.eyeRadius * 2;
        const sides = [
          { left: eye.x - reach, top: eye.y - 2, right: eye.x - face.eyeRadius + 1, bottom: eye.y + 2 },
          { left: eye.x + face.eyeRadius - 1, top: eye.y - 2, right: eye.x + reach, bottom: eye.y + 2 },
          { left: eye.x - 2, top: eye.y - reach, right: eye.x + 2, bottom: eye.y - face.eyeRadius + 1 },
          { left: eye.x - 2, top: eye.y + face.eyeRadius - 1, right: eye.x + 2, bottom: eye.y + reach },
        ];
        return sides.some((side) => mask.count(side) === 0);
      });
    });
    expect(bad).toEqual([]);
  });

  it("rests every head item on the head, above the eyes", () => {
    const bad = each((face, mask, slot) => {
      if (slot !== "head" || !mask.bounds) return slot === "head";
      const eyeTop = Math.min(face.eyes[0].y, face.eyes[1].y) - face.eyeRadius;
      if (mask.bounds.bottom > eyeTop) return true;
      // Touches the head: some of its pixels lie over the cat, not floating above the ears.
      return overlap(mask, face.sprite) < 20;
    });
    expect(bad).toEqual([]);
  });

  it("hangs every neck item from the chin, below the mouth", () => {
    const bad = each((face, mask, slot) => {
      if (slot !== "neck" || !mask.bounds) return slot === "neck";
      if (mask.bounds.top < face.mouth[1]!.bottom) return true;
      return mask.count(around(face.chin, 3)) === 0;
    });
    expect(bad).toEqual([]);
  });

  it("stays in the room every cat container leaves around the sprite", () => {
    const bad = each((_face, mask) => mask.bounds != null && (mask.bounds.left < -MARGIN || mask.bounds.top < -MARGIN || mask.bounds.right > SIZE + MARGIN || mask.bounds.bottom > SIZE + MARGIN));
    expect(bad).toEqual([]);
  });

  it("matches the anchors on file (re-run scripts/extract-anchors.ts after changing a sprite)", async () => {
    const onFile = JSON.parse(readFileSync(resolve(import.meta.dirname, "../src/data/cat-anchors.json"), "utf8")) as Record<string, unknown>;
    for (const cat of CATS) {
      const open = measure(await load(spritePath(cat.id, "normal")));
      for (const sprite of CAT_SPRITES) {
        const { eyesFound: _found, ...fresh } = measure(await load(spritePath(cat.id, sprite)));
        fresh.eyeCenter = open.eyeCenter;
        fresh.eyeSpan = open.eyeSpan;
        expect(onFile[`${cat.id}:${sprite}`], `${cat.id}:${sprite}`).toEqual(fresh);
      }
    }
  });
});

function each(fails: (face: Face, mask: Mask, slot: "head" | "face" | "neck") => boolean): string[] {
  const bad: string[] = [];
  for (const cat of CATS) {
    for (const sprite of CAT_SPRITES) {
      const face = faces.get(`${cat.id}:${sprite}`)!;
      for (const item of ACCESSORIES) {
        if (fails(face, masks.get(`${cat.id}:${sprite}:${item.id}`)!, item.slot)) bad.push(`${cat.id}:${sprite} ${item.id}`);
      }
    }
  }
  return bad;
}

/** The accessory's alpha in sprite pixels, placed as CatFace places it. Coordinates may run into the margin. */
async function drawn(id: string, cat: string, sprite: CatSpriteName): Promise<Mask> {
  const box = placeAccessory(id, cat, sprite);
  const alpha = new Uint8Array(FRAME * FRAME);
  if (box) {
    const w = Math.max(1, Math.round((box.w / 100) * SIZE));
    const h = Math.max(1, Math.round((box.h / 100) * SIZE));
    const left = Math.round((box.x / 100) * SIZE) + MARGIN;
    const top = Math.round((box.y / 100) * SIZE) + MARGIN;
    const art = await sharp(resolve(import.meta.dirname, `../public/accessories/${id}.webp`)).resize(w, h, { fit: "fill" }).ensureAlpha().raw().toBuffer();
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const fx = left + x;
        const fy = top + y;
        if (fx < 0 || fy < 0 || fx >= FRAME || fy >= FRAME) continue;
        alpha[fy * FRAME + fx] = art[(y * w + x) * 4 + 3]!;
      }
    }
  }
  const covered = (x: number, y: number) => {
    const fx = Math.round(x) + MARGIN;
    const fy = Math.round(y) + MARGIN;
    return fx >= 0 && fy >= 0 && fx < FRAME && fy < FRAME && alpha[fy * FRAME + fx]! >= SOLID;
  };
  let bounds: Box | null = null;
  for (let fy = 0; fy < FRAME; fy += 1) {
    for (let fx = 0; fx < FRAME; fx += 1) {
      if (alpha[fy * FRAME + fx]! < SOLID) continue;
      const x = fx - MARGIN;
      const y = fy - MARGIN;
      bounds = bounds
        ? { left: Math.min(bounds.left, x), top: Math.min(bounds.top, y), right: Math.max(bounds.right, x), bottom: Math.max(bounds.bottom, y) }
        : { left: x, top: y, right: x, bottom: y };
    }
  }
  const count = (area: Box) => {
    let n = 0;
    for (let y = Math.ceil(area.top); y <= area.bottom; y += 1) for (let x = Math.ceil(area.left); x <= area.right; x += 1) if (covered(x, y)) n += 1;
    return n;
  };
  return { alpha, count, covered, bounds };
}

function overlap(mask: Mask, sprite: Rgba): number {
  let n = 0;
  for (let y = 0; y < SIZE; y += 1) for (let x = 0; x < SIZE; x += 1) if (mask.covered(x, y) && pixel(sprite, x, y)[3] >= SOLID) n += 1;
  return n;
}

/** Eyes come from the open-eyed sprite of the same cat (shut eyes are drawn in the same place). */
function readFace(image: Rgba, open: ReturnType<typeof measure>): Face {
  const span = open.eyeSpan * SIZE;
  const center = { x: open.eyeCenter.x * SIZE, y: open.eyeCenter.y * SIZE };
  const eyes: [Point, Point] = [
    { x: center.x - span / 2, y: center.y },
    { x: center.x + span / 2, y: center.y },
  ];
  const midX = Math.round(center.x);
  let chinY = SIZE - 1;
  while (chinY > 0 && pixel(image, midX, chinY)[3] < 40) chinY -= 1;
  let skullY = 0;
  while (skullY < SIZE - 10 && ![...Array(10).keys()].every((k) => pixel(image, midX, skullY + k)[3] >= 40)) skullY += 1;
  return { eyes, eyeRadius: Math.round(SIZE * 0.07), mouth: mouthZone(image, center, chinY), chin: { x: midX, y: chinY }, skull: { x: midX, y: skullY }, sprite: image };
}

/**
 * The nose is the first pink run on the middle column below the eyes (an open mouth's tongue is pink too, lower
 * down). The zone is the narrow nose, then the mouth's two curls under it.
 */
function mouthZone(image: Rgba, eyes: Point, chinY: number): Box[] {
  const midX = Math.round(eyes.x);
  const scores: { y: number; score: number }[] = [];
  for (let y = Math.round(eyes.y + SIZE * 0.06); y < chinY - SIZE * 0.08; y += 1) {
    let score = -Infinity;
    for (let x = midX - 3; x <= midX + 3; x += 1) {
      const [r, g, b, a] = pixel(image, x, y);
      if (a >= 200) score = Math.max(score, r - (g + b) / 2);
    }
    scores.push({ y, score });
  }
  // First three pink rows in a row; a gray-blue cat's nose is only faintly pink.
  const noseY = scores.find((_entry, i) => scores.slice(i, i + 3).every((row) => row.score > 22))?.y ?? Math.round((eyes.y + chinY) / 2);
  const noseTop = noseY - 2;
  const mouthTop = noseY + Math.round(SIZE * 0.04);
  const bottom = Math.min(chinY - Math.round(SIZE * 0.06), noseTop + Math.round(SIZE * 0.14));
  return [
    { left: midX - SIZE * 0.05, top: noseTop, right: midX + SIZE * 0.05, bottom: mouthTop },
    { left: midX - SIZE * 0.1, top: mouthTop, right: midX + SIZE * 0.1, bottom },
  ];
}

function around(point: Point, radius: number): Box {
  return { left: point.x - radius, top: point.y - radius, right: point.x + radius, bottom: point.y + radius };
}
