import art from "../data/accessory-art.json";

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
] as const;

export type AccessoryId = (typeof ACCESSORIES)[number]["id"];
export type AccessorySlot = "head" | "face" | "neck";

export type Equipped = {
  head?: string;
  face?: string;
  neck?: string;
};

type Art = { cx: number; cy: number; width: number; pixelWidth: number; pixelHeight: number };
const ART = art as Record<string, Art>;

export type AccessoryBox = { x: number; y: number; w: number; h: number };

export function accessoryById(id: string): (typeof ACCESSORIES)[number] | undefined {
  return ACCESSORIES.find((item) => item.id === id);
}

/** Percentages of the 256px sprite box. Aspect stays, and the box is shifted inside the sprite. */
export function accessoryBox(id: string): AccessoryBox | null {
  const item = ART[id];
  if (!item || item.pixelWidth <= 0 || item.pixelHeight <= 0) return null;
  const aspect = item.pixelHeight / item.pixelWidth;
  let w = item.width;
  let h = w * aspect;
  if (w > 256) {
    h *= 256 / w;
    w = 256;
  }
  if (h > 256) {
    w *= 256 / h;
    h = 256;
  }
  const x = clamp(item.cx - w / 2, 0, 256 - w);
  const y = clamp(item.cy - h / 2, 0, 256 - h);
  return { x: (x / 256) * 100, y: (y / 256) * 100, w: (w / 256) * 100, h: (h / 256) * 100 };
}

export function accessorySrc(id: string): string {
  return `/accessories/${id}.webp`;
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}
