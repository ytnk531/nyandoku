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
  neck: { x: number; y: number };
  neckWidth: number;
};

export type AnchorName = "headTop" | "eyeCenter" | "neck";

/** Which point of the accessory art meets the anchor, and how wide it is relative to that anchor. */
export type AccessoryFit = {
  anchor: AnchorName;
  origin: "bottom" | "center" | "top";
  widthScale: number;
  /** Horizontal shift as a fraction of the anchor's width. Positive is to the right. */
  shift?: number;
};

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

/** Fractions of the sprite, from 0 to 1. Shrinks around the anchor so the art stays inside the cell. */
export function placeOnAnchors(fit: AccessoryFit, aspect: number, anchors: Anchors): PlacedBox {
  const point = fit.anchor === "headTop" ? anchors.headTop : fit.anchor === "eyeCenter" ? anchors.eyeCenter : anchors.neck;
  const span = fit.anchor === "headTop" ? anchors.headWidth : fit.anchor === "eyeCenter" ? anchors.eyeSpan : anchors.neckWidth;
  let w = Math.max(0.02, span * fit.widthScale);
  let h = w * aspect;
  const pinX = clamp(point.x + (fit.shift ?? 0) * span, 0, 1);
  const pinY = clamp(point.y, 0, 1);
  let scale = 1;
  if (w > 1) scale = Math.min(scale, 1 / w);
  if (h > 1) scale = Math.min(scale, 1 / h);
  const roomY = fit.origin === "bottom" ? pinY : fit.origin === "top" ? 1 - pinY : Math.min(pinY, 1 - pinY) * 2;
  if (h > 0 && roomY > 0) scale = Math.min(scale, roomY / h);
  const roomX = Math.min(pinX, 1 - pinX) * 2;
  if (w > 0 && roomX > 0) scale = Math.min(scale, roomX / w);
  w *= scale;
  h *= scale;
  const x = clamp(pinX - w / 2, 0, Math.max(0, 1 - w));
  const y = clamp(fit.origin === "bottom" ? pinY - h : fit.origin === "top" ? pinY : pinY - h / 2, 0, Math.max(0, 1 - h));
  return { x, y, w, h };
}

export function avatarIds(): AvatarId[] {
  return CATS.map((cat) => cat.id);
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}
