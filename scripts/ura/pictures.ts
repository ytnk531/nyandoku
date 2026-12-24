/**
 * Pictures for お絵かきロジック, drawn down to n×n cells from Lucide's line icons (ISC license,
 * the same package the app's buttons use). Only make.ts runs this; the page ships the cells.
 */
import sharp from "sharp";

/** icon name, title, and which sizes and styles still read as the thing (s: line, f: filled). */
const ICONS: [string, string, string][] = [
  ["heart", "ハート", "10f"], ["star", "ほし", "10f"], ["umbrella", "かさ", "10f"], ["fish", "さかな", "10f"], ["ghost", "おばけ", "10s"], ["trophy", "トロフィー", "10f"],
  ["sailboat", "ヨット", "10f"], ["moon", "みかづき", "10f"], ["zap", "いなずま", "10f"], ["tree-pine", "もみの木", "10f"], ["gift", "プレゼント", "10s"], ["bug", "むし", "10f"],
  ["crown", "おうかん", "10f"], ["mountain", "山", "10f"], ["turtle", "かめ", "10s"], ["anchor", "いかり", "10s"], ["coffee", "コーヒー", "10s"], ["plane", "ひこうき", "10f"],
  ["cat", "ねこ", "15s"], ["dog", "いぬ", "15s"], ["rabbit", "うさぎ", "15s"], ["squirrel", "りす", "15s"], ["snail", "かたつむり", "15s"], ["bird", "ことり", "15s"], ["rat", "ねずみ", "15s"],
  ["skull", "がいこつ", "15s"], ["ice-cream-cone", "アイスクリーム", "15s"], ["egg-fried", "めだまやき", "15s"], ["pizza", "ピザ", "15s"], ["cherry", "さくらんぼ", "15s"], ["rocket", "ロケット", "15s"],
  ["flower", "はな", "15s"], ["hand", "て", "15s"], ["croissant", "クロワッサン", "15s"], ["wheat", "むぎ", "15s"],
  ["apple", "りんご", "12s15s"], ["bell", "すず", "12s15s"], ["key", "かぎ", "12s15s"], ["car", "くるま", "12s15s"], ["truck", "トラック", "12s15s"], ["cup-soda", "ソーダ", "12s15s"], ["lightbulb", "でんきゅう", "12s15s"],
  ["sprout", "ふたば", "12s15s"], ["tent", "テント", "12s15s"], ["house", "いえ", "12s15s"], ["glasses", "めがね", "12s15s"], ["hammer", "かなづち", "12s15s"], ["flame", "ほのお", "12s15s"], ["carrot", "にんじん", "12s15s"],
  ["feather", "はね", "12s15s"], ["cloud", "くも", "12s15s"], ["sword", "つるぎ", "12s15s"], ["candy", "キャンディ", "12s15s"], ["paw-print", "あしあと", "12f"], ["banana", "バナナ", "12s15s"], ["clover", "クローバー", "12s15s"],
  ["leaf", "はっぱ", "12s15s"], ["bone", "ほね", "12s15s"], ["cookie", "クッキー", "12s15s"], ["guitar", "ギター", "12s15s"], ["castle", "おしろ", "12s15s"], ["lollipop", "ぺろぺろキャンディ", "12s15s"], ["milk", "ぎゅうにゅう", "12s15s"],
  ["shirt", "シャツ", "12s15s"], ["alarm-clock", "めざまし", "12s15s"], ["camera", "カメラ", "12s15s"], ["gem", "ほうせき", "12s15s"], ["beer", "ジョッキ", "12s15s"], ["cake", "ケーキ", "12s15s"], ["sofa", "ソファ", "12s15s"], ["ship", "ふね", "12s15s"],
];

type Node = [string, Record<string, string>];

export async function pictures(n: number): Promise<{ name: string; s: number[] }[]> {
  const out: { name: string; s: number[] }[] = [];
  for (const [icon, name, look] of ICONS) {
    if (!look.includes(String(n))) continue;
    const { __iconData } = (await import(new URL(`../../node_modules/lucide-react/dist/esm/icons/${icon}.mjs`, import.meta.url).href)) as { __iconData: { node: Node[] } };
    const shapes = __iconData.node.map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).map(([key, value]) => (key === "key" ? "" : `${key}="${value}"`)).join(" ")}/>`).join("");
    const filled = look.includes(`${n}f`);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${n * 16}" height="${n * 16}" viewBox="1 1 22 22"><rect width="24" height="24" fill="white"/><g fill="${filled ? "black" : "none"}" stroke="black" stroke-width="${filled ? 1 : 1.8}" stroke-linecap="round" stroke-linejoin="round">${shapes}</g></svg>`;
    const pixels = await sharp(Buffer.from(svg)).resize(n, n, { kernel: "cubic" }).greyscale().raw().toBuffer();
    out.push({ name, s: [...pixels].map((value) => (value < 140 ? 1 : 0)) });
  }
  return out;
}
