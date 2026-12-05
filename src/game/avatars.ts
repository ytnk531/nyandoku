export const CATS = [
  { id: "hachiware", name: "はちわれ", price: 0 },
  { id: "chatora", name: "茶トラ", price: 80 },
  { id: "mike", name: "三毛", price: 200 },
  { id: "kuro", name: "黒猫", price: 360 },
  { id: "siamese", name: "シャム", price: 560 },
  { id: "sabatora", name: "サバトラ", price: 820 },
  { id: "blue", name: "ロシアンブルー", price: 1140 },
] as const;

export type AvatarId = (typeof CATS)[number]["id"];

const KNOWN = new Set<string>(CATS.map((cat) => cat.id));

export function catById(id: string): (typeof CATS)[number] | undefined {
  return CATS.find((cat) => cat.id === id);
}

export function knownAvatar(id: string): AvatarId {
  return KNOWN.has(id) ? (id as AvatarId) : "hachiware";
}
