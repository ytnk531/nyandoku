import type { CatMood } from "../game/cat-mood.ts";
import { REGION_PALETTE } from "../game/palette.ts";
import { CatFace, MarkX } from "./CatFace.tsx";

const FACES: { mood: CatMood; label: string; lookX?: number; lookY?: number }[] = [
  { mood: "calm", label: "ふつう" },
  { mood: "sleep", label: "ねむり" },
  { mood: "look", label: "みる", lookX: 1, lookY: 0.35 },
  { mood: "startle", label: "びくっ" },
  { mood: "blink", label: "まばたき" },
  { mood: "smile", label: "えがお" },
  { mood: "tilt", label: "かしげる" },
  { mood: "worry", label: "こまる" },
  { mood: "excited", label: "わくわく" },
  { mood: "drowsy", label: "うとうと" },
];

export function FaceDemo({ onExit }: { onExit: () => void }) {
  return (
    <main data-testid="face-demo" className="mx-auto min-h-dvh w-full max-w-[560px] px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-8">
      <h1 className="px-1 text-lg font-black">ねこの表情</h1>
      <p className="mt-1 px-1 text-sm leading-6 text-[#7a635c]">盤の上では、置いたときやヒント、放置でこの顔に切り替わります。</p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        {FACES.map((face) => (
          <figure key={face.mood} data-testid={`face-${face.mood}`} className="rounded-[24px] bg-white p-3 text-center shadow-[0_8px_20px_rgba(78,64,55,0.06)]">
            <div className="mx-auto flex h-28 w-28 items-center justify-center rounded-[22px]" style={{ background: "#A8D98F" }}>
              <CatFace mood={face.mood} lookX={face.lookX ?? 0} lookY={face.lookY ?? 0} sizes="96px" className="h-24 w-24" />
            </div>
            <figcaption className="mt-2 text-sm font-black">{face.label}</figcaption>
          </figure>
        ))}
      </div>
      <h2 className="mt-6 px-1 text-sm font-black">32px</h2>
      <div className="mt-2 flex flex-wrap gap-1" data-testid="face-32">
        {REGION_PALETTE.map((paint) => (
          <div key={paint.color} className="flex h-8 w-8 items-center justify-center rounded-[8px] shadow-[0_1px_2px_rgba(78,64,55,0.16)]" style={{ background: paint.color }} title={paint.name}>
            <CatFace />
          </div>
        ))}
        <div className="flex h-8 w-8 items-center justify-center rounded-[8px] bg-[#F2A766] shadow-[0_1px_2px_rgba(78,64,55,0.16)]" title="×">
          <MarkX />
        </div>
      </div>
      <button type="button" className="mt-4 h-11 w-full rounded-full bg-white text-sm font-black text-[#3d302c] ring-1 ring-[#e7dacf]" onClick={onExit}>
        問題に戻る
      </button>
    </main>
  );
}
