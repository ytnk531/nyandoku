import anchorsData from "../data/cat-anchors.json";
import fitData from "../data/accessory-fit.json";
import art from "../data/accessory-art.json";
import { CATS, knownAvatar, type AvatarId } from "./avatars.ts";

const SPRITES = ["normal", "smile", "sleep", "worried", "blink", "surprised"] as const;

/** Where a hat, glasses, or collar attaches on one sprite. Fractions of the sprite. */
export type Anchors = {
  headTop: { x: number; y: number };
  headWidth: number;
  eyeCenter: { x: number; y: number };
  eyeSpan: number;
  /** Bottom of the chin, in the middle. Collars hug the jaw from here. */
  neck: { x: number; y: number };
  /** Jaw width a little above the chin. */
  neckWidth: number;
};

export type AnchorName = "headTop" | "eyeCenter" | "neck";

/** Which point of the accessory art meets the anchor, and how wide it is relative to that anchor. */
export type AccessoryFit = {
  anchor: AnchorName;
  /** Height in the art, from 0 (top edge) to 1 (bottom edge), that sits on the anchor. A hat's brim, a collar's band. */
  pin: number;
  widthScale: number;
  /** Horizontal shift as a fraction of the anchor's width. Positive is to the right. */
  shift?: number;
  /** Vertical shift as a fraction of the anchor's width. Positive is down. */
  drop?: number;
};

/**
 * How far art may reach past the sprite, as a fraction of it. A hat rises above the ears and a collar
 * hangs under the chin; every place that draws a cat leaves this much room around the sprite.
 */
export const OVERFLOW = 0.16;

export type PlacedBox = { x: number; y: number; w: number; h: number };

const ANCHORS = anchorsData as Record<string, Anchors>;
const FITS = fitData as Record<string, AccessoryFit>;
const ART = art as Record<string, { pixelWidth: number; pixelHeight: number }>;

export function anchorKey(avatar: string, sprite: string): string {
  return `${knownAvatar(avatar)}:${sprite}`;
}

export function anchorsFor(avatar: string, sprite: string): Anchors | null {
  return ANCHORS[anchorKey(avatar, sprite)] ?? null;
}

export function accessoryFit(id: string): AccessoryFit | null {
  return FITS[id] ?? null;
}

export function knownAnchorKeys(): string[] {
  return CATS.flatMap((cat) => SPRITES.map((sprite) => anchorKey(cat.id, sprite)));
}

export function missingAnchors(): string[] {
  return knownAnchorKeys().filter((key) => ANCHORS[key] == null);
}

/** Percentages of the sprite. The same box is used on the board, in the cat room, and on the clear card. */
export function placeAccessory(id: string, avatar: string, sprite: string): PlacedBox | null {
  const fit = FITS[id];
  const image = ART[id];
  const anchors = anchorsFor(avatar, sprite);
  if (!fit || !image || !anchors || image.pixelWidth <= 0 || image.pixelHeight <= 0) return null;
  const box = placeOnAnchors(fit, image.pixelHeight / image.pixelWidth, anchors);
  return { x: box.x * 100, y: box.y * 100, w: box.w * 100, h: box.h * 100 };
}

/** Fractions of the sprite. Shrinks around the anchor so the art stays within OVERFLOW of the sprite. */
export function placeOnAnchors(fit: AccessoryFit, aspect: number, anchors: Anchors): PlacedBox {
  const point = fit.anchor === "headTop" ? anchors.headTop : fit.anchor === "eyeCenter" ? anchors.eyeCenter : anchors.neck;
  const span = fit.anchor === "headTop" ? anchors.headWidth : fit.anchor === "eyeCenter" ? anchors.eyeSpan : anchors.neckWidth;
  const lo = -OVERFLOW;
  const hi = 1 + OVERFLOW;
  let w = Math.max(0.02, span * fit.widthScale);
  let h = w * aspect;
  const pinX = clamp(point.x + (fit.shift ?? 0) * span, lo, hi);
  const pinY = clamp(point.y + (fit.drop ?? 0) * span, lo, hi);
  const pin = clamp(fit.pin, 0, 1);
  let scale = 1;
  // Room above and below the pin, and to each side of it.
  if (pin > 0) scale = Math.min(scale, (pinY - lo) / (h * pin));
  if (pin < 1) scale = Math.min(scale, (hi - pinY) / (h * (1 - pin)));
  scale = Math.min(scale, (Math.min(pinX - lo, hi - pinX) * 2) / w);
  w *= scale;
  h *= scale;
  return { x: pinX - w / 2, y: pinY - h * pin, w, h };
}

export function avatarIds(): AvatarId[] {
  return CATS.map((cat) => cat.id);
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}
