import { REGION_PALETTE } from "../game/palette.ts";
import { CatFace } from "./CatFace.tsx";

const SIZE = 5;
const TOP = 2;
const BOTTOM = 17;

type Option = "away" | "link" | "hatch" | "note";

const OPTIONS: { id: Option; title: string; body: string }[] = [
  {
    id: "away",
    title: "A  離れる",
    body: "ぶつかった2匹だけが困り顔になり、互いの反対側へ少し傾きます。",
  },
  {
    id: "link",
    title: "B  結ぶ",
    body: "2匹のあいだを、細い点線と薄い赤で結びます。ほかのマスはそのままです。",
  },
  {
    id: "hatch",
    title: "C  列を薄く",
    body: "ルールを破っている列だけ、薄い斜線で色を落とします。",
  },
  {
    id: "note",
    title: "D  ひとこと",
    body: "ねこに小さな汗を置き、下の一行で理由を書きます。",
  },
];

export function ConflictDemo({ onExit }: { onExit: () => void }) {
  return (
    <main data-testid="conflict-demo" className="mx-auto min-h-dvh w-full max-w-[560px] px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-8">
      <h1 className="px-1 text-lg font-black">ぶつかりの見せ方</h1>
      <p className="mt-1 px-1 text-sm leading-6 text-[#7a635c]">まだ盤には入れていません。同じ列に2匹いる例で、4つの静かな案です。</p>
      <div className="mt-4 grid gap-4">
        {OPTIONS.map((option) => (
          <section key={option.id} data-testid={`conflict-${option.id}`} className="rounded-[24px] bg-white p-3 shadow-[0_8px_20px_rgba(78,64,55,0.06)]">
            <h2 className="px-1 text-sm font-black">{option.title}</h2>
            <p className="mt-1 px-1 text-sm leading-6 text-[#7a635c]">{option.body}</p>
            <MiniBoard option={option.id} />
            {option.id === "note" ? (
              <p className="mt-3 rounded-full bg-[#fff7f4] px-4 py-3 text-center text-sm font-bold text-[#7a635c] ring-1 ring-[#f0e4dc]">同じ列に2匹います</p>
            ) : null}
          </section>
        ))}
      </div>
      <button type="button" className="mt-4 h-11 w-full rounded-full bg-white text-sm font-black text-[#3d302c] ring-1 ring-[#e7dacf]" onClick={onExit}>
        問題に戻る
      </button>
    </main>
  );
}

function MiniBoard({ option }: { option: Option }) {
  return (
    <div className="relative mt-3 grid grid-cols-5 gap-1.5">
      {Array.from({ length: SIZE * SIZE }, (_, index) => {
        const column = index % SIZE;
        const cat = index === TOP || index === BOTTOM;
        const linked = option === "link" && cat;
        const hatched = option === "hatch" && column === TOP % SIZE;
        return (
          <div
            key={index}
            className="relative flex aspect-square items-center justify-center overflow-hidden rounded-[10px]"
            style={{
              background: linked ? mix(REGION_PALETTE[column]!.color, "#f3b7be", 0.55) : REGION_PALETTE[column]!.color,
            }}
          >
            {hatched ? <span className="absolute inset-0" style={{ background: hatch }} /> : null}
            {cat ? (
              <CatFace
                mood={option === "away" ? "worry" : "calm"}
                lean={option === "away"}
                lookX={option === "away" ? lean(index).x : 0}
                lookY={option === "away" ? lean(index).y : 0}
                className="h-[86%] w-[86%]"
                sizes="64px"
              />
            ) : null}
            {option === "note" && cat ? <Sweat /> : null}
          </div>
        );
      })}
      {option === "link" ? <Link /> : null}
    </div>
  );
}

function lean(index: number): { x: number; y: number } {
  if (index === TOP) return { x: -0.85, y: -1 };
  if (index === BOTTOM) return { x: 0.85, y: 1 };
  return { x: 0, y: 0 };
}

function Sweat() {
  return (
    <svg viewBox="0 0 16 20" aria-hidden="true" className="absolute top-0.5 right-0.5 h-3.5 w-3">
      <path d="M8 1.2 C8 1.2 2.2 9 2.2 12.2 a5.8 5.8 0 0 0 11.6 0 C13.8 9 8 1.2 8 1.2Z" fill="#b9e4f2" stroke="#5c3d32" strokeWidth="1.4" />
    </svg>
  );
}

function Link() {
  const top = 21;
  const bottom = 57;
  const x = ((2 + 0.5) / SIZE) * 100;
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <line x1={x} y1={top} x2={x} y2={bottom} stroke="#c45b66" strokeWidth="1.1" strokeDasharray="2.2 1.8" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const hatch = "repeating-linear-gradient(-45deg, rgba(61,48,44,0.16) 0 1px, transparent 1px 7px), rgba(255,250,248,0.28)";

function mix(hex: string, other: string, amount: number): string {
  const a = rgb(hex);
  const b = rgb(other);
  const channel = (index: number) => Math.round(a[index]! * (1 - amount) + b[index]! * amount);
  return `rgb(${channel(0)} ${channel(1)} ${channel(2)})`;
}

function rgb(hex: string): [number, number, number] {
  const value = hex.replace("#", "");
  return [parseInt(value.slice(0, 2), 16), parseInt(value.slice(2, 4), 16), parseInt(value.slice(4, 6), 16)];
}
