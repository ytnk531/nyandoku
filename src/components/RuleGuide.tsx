import { useState, type ReactNode } from "react";
import { CatFace, MarkX, NekoCan } from "./CatFace.tsx";
import { TREAT_POINTS } from "../game/points.ts";
import { Sheet, SheetTitle } from "./ui/sheet.tsx";

/** The goal first (what a solved board looks like), then how to tap, then lives: a player who skips early still knows what to aim for. */
const SLIDES = [
  {
    title: "同じ行・列にネコは1匹だけ",
    body: "1つの行または列に置けるネコは1匹だけです。",
    demo: "row" as const,
  },
  {
    title: "各エリアにネコを1匹",
    body: "色分けされた各エリアには、必ずネコを1匹ずつ配置します。",
    demo: "region" as const,
  },
  {
    title: "ネコの周囲8マスは使えない",
    body: "ネコ同士は縦横だけでなく、斜めにも隣接できません。",
    demo: "near" as const,
  },
  {
    title: "クリア条件",
    body: "すべての行・列・エリアにネコを1匹ずつ置き、隣接を避ければクリアです。",
    demo: "win" as const,
  },
  {
    title: "1回タップは×",
    body: "空のマスは×が付きます。×のマスは空に戻ります。ねこのいるマスは×になります。",
    demo: "x" as const,
  },
  {
    title: "2回タップはねこ",
    body: "同じマスをすばやく2回タップすると、空や×にはねこが乗ります。ねこのマスは空に戻ります。",
    demo: "cat" as const,
  },
  {
    title: "ねこ缶は3つ",
    body: `違う場所にねこを置くとねこ缶が1つ減り、そのマスは×になります。はじめてクリアしたとき、残ったねこ缶はねこにあげて、1つにつき${TREAT_POINTS}ポイントもらえます。0になるとゲームオーバー。盤面はそのまま、ここから続けることもできます。`,
    demo: "lives" as const,
  },
];

type RuleGuideProps = {
  open: boolean;
  onClose: () => void;
};

export function RuleGuide({ open, onClose }: RuleGuideProps) {
  const [index, setIndex] = useState(0);
  if (!open) return null;
  const slide = SLIDES[index] ?? SLIDES[0]!;

  return (
    <Sheet onClose={onClose}>
        <div className="flex items-start justify-between gap-3">
          <SheetTitle className="pt-1 text-base font-black text-[#3d302c]">にゃんどくの遊び方</SheetTitle>
          <button
            type="button"
            className="rounded-full border border-[#67c5bf] bg-white px-3 py-1.5 text-xs font-black text-[#3d302c]"
            onClick={onClose}
          >
            スキップ
          </button>
        </div>
        <p className="mt-4 text-sm font-black text-[#3d302c]">{slide.title}</p>
        <p className="mt-1 text-sm leading-6 text-[#7a635c]">{slide.body}</p>
        <div className="relative mt-3 flex h-44 items-center justify-center rounded-2xl bg-white">
          <button
            type="button"
            aria-label="前のルール例"
            className="absolute left-2 flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#7a635c] shadow ring-1 ring-[#e7dacf] disabled:opacity-30"
            disabled={index === 0}
            onClick={() => setIndex((value) => Math.max(0, value - 1))}
          >
            ‹
          </button>
          <Demo kind={slide.demo} />
          <button
            type="button"
            aria-label="次のルール例"
            className="absolute right-2 flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#7a635c] shadow ring-1 ring-[#e7dacf] disabled:opacity-30"
            disabled={index === SLIDES.length - 1}
            onClick={() => setIndex((value) => Math.min(SLIDES.length - 1, value + 1))}
          >
            ›
          </button>
        </div>
        <div className="mt-3 flex justify-center gap-1.5">
          {SLIDES.map((item, dot) => (
            <span key={item.title} className={`h-1.5 w-1.5 rounded-full ${dot === index ? "bg-[#3d302c]" : "bg-[#e7dacf]"}`} />
          ))}
        </div>
    </Sheet>
  );
}

function Demo({ kind }: { kind: (typeof SLIDES)[number]["demo"] }) {
  if (kind === "x") {
    return (
      <div className="flex gap-3">
        <Cell color="#67c5bf">
          <MarkX />
        </Cell>
        <Cell color="#67c5bf" />
      </div>
    );
  }
  if (kind === "cat") {
    return (
      <Cell color="#a9d893">
        <CatFace className="h-12 w-12" />
      </Cell>
    );
  }
  if (kind === "lives") {
    return (
      <p className="flex items-center gap-1">
        <NekoCan filled />
        <NekoCan filled />
        <NekoCan filled={false} />
      </p>
    );
  }
  if (kind === "row") {
    return (
      <div className="flex gap-2">
        <Cell color="#6cb6dc" />
        <Cell color="#6cb6dc">
          <CatFace className="h-8 w-8" />
        </Cell>
        <Cell color="#6cb6dc" />
      </div>
    );
  }
  if (kind === "region") {
    return (
      <div className="grid grid-cols-2 gap-2">
        <Cell color="#e8c94f" />
        <Cell color="#e8c94f">
          <CatFace className="h-8 w-8" />
        </Cell>
        <Cell color="#d896b3" />
        <Cell color="#d896b3" />
      </div>
    );
  }
  if (kind === "near") {
    return (
      <div className="grid grid-cols-3 gap-1.5">
        {Array.from({ length: 9 }, (_, index) => (
          <Cell key={index} color={index === 4 ? "#a9d893" : "#f3e7df"}>
            {index === 4 ? <CatFace className="h-7 w-7" /> : null}
          </Cell>
        ))}
      </div>
    );
  }
  return <p className="text-2xl font-black text-[#3d302c]">クリア！</p>;
}

function Cell({ color, children }: { color: string; children?: ReactNode }) {
  return (
    <div className="flex h-16 w-16 items-center justify-center rounded-2xl [forced-color-adjust:none] shadow-[0_1px_2px_rgba(78,64,55,0.16)]" style={{ backgroundColor: color }}>
      {children}
    </div>
  );
}
