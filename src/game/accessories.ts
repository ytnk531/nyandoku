import art from "../data/accessory-art.json";
import { placeAccessory } from "./placement.ts";

export { placeAccessory };

export const ACCESSORIES = [
  { id: "collar-red-bell", name: "赤いくびわ", slot: "neck", price: 40 },
  { id: "ribbon-pink", name: "ピンクのリボン", slot: "head", price: 45 },
  { id: "collar-blue-heart", name: "ハートのくびわ", slot: "neck", price: 50 },
  { id: "bandana-green", name: "緑のバンダナ", slot: "neck", price: 55 },
  { id: "glasses", name: "メガネ", slot: "face", price: 70 },
  { id: "bowtie-navy", name: "紺のちょうネクタイ", slot: "neck", price: 80 },
  { id: "flower-crown", name: "花かんむり", slot: "head", price: 90 },
  { id: "straw-hat", name: "麦わら帽子", slot: "head", price: 100 },
  { id: "santa-hat", name: "サンタ帽", slot: "head", price: 120 },
  { id: "crown", name: "王冠", slot: "head", price: 160 },
  // Not sold: given to one player (src/game/honors.ts). Price 0, so it adds nothing to points spent.
  { id: "gold-crown", name: "金の王冠", slot: "head", price: 0, exclusive: true },
] as const;

/** Items that are given, never bought: the cat room shows them only to a player who has one. */
export function isExclusive(id: string): boolean {
  const item = accessoryById(id);
  return !!item && "exclusive" in item && item.exclusive;
}

export type AccessoryId = (typeof ACCESSORIES)[number]["id"];
export type AccessorySlot = "head" | "face" | "neck";

export type Equipped = {
  head?: string;
  face?: string;
  neck?: string;
};

const ART = art as Record<string, { pixelWidth: number; pixelHeight: number }>;

export function accessoryById(id: string): (typeof ACCESSORIES)[number] | undefined {
  return ACCESSORIES.find((item) => item.id === id);
}

export function accessoryPixels(id: string): { pixelWidth: number; pixelHeight: number } | null {
  const item = ART[id];
  if (!item || item.pixelWidth <= 0 || item.pixelHeight <= 0) return null;
  return item;
}

export function accessorySrc(id: string): string {
  return `/accessories/${id}.webp`;
}
