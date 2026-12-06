import { useState } from "react";
import type { IntroTechnique } from "../game/technique-intro.ts";
import { MarkX } from "./CatFace.tsx";

/**
 * A short lesson shown the first time a puzzle needs a technique.
 * Each lesson has a small board: the lit colors or lines are where to look,
 * and the × are what the technique rules out.
 */
type Lesson = {
  name: string;
  title: string;
  body: string[];
  /** One letter per cell, a row per string. Same letter, same color. */
  board: string[];
  /** Letters (colors) or "r<row>" lines that the reasoning starts from. */
  lit: string[];
  /** "row,col" cells the technique turns into ×. */
  marks: string[];
};

const COLORS: Record<string, string> = {
  a: "#e5bb4b",
  b: "#6dbce7",
  c: "#b0d995",
  d: "#c9b4e3",
  e: "#a9bfd7",
  P: "#ec86b6",
  Q: "#4bb5b3",
  R: "#ffab6d",
};

const LESSONS: Record<IntroTechnique, Lesson> = {
  lock: {
    name: "ロック",
    title: "色が1つの行にそろったら",
    body: [
      "ピンクのエリアで置けるマスが、ぜんぶ同じ行にあります。ピンクのねこはこの行のどこかに入ります。",
      "だから、この行のほかの色のマスは×です。列でも、行と色を入れ替えても同じです。",
    ],
    board: ["aaabb", "cPPPb", "ccddd"],
    lit: ["P"],
    marks: ["1,0", "1,4"],
  },
  attack: {
    name: "攻撃",
    title: "置くと色をふさぐマス",
    body: [
      "ピンクのエリアは3マスです。×のマスにねこを置くと、同じ行・列と斜めも含めたまわりで、ピンクの3マスがすべてふさがります。",
      "ピンクの居場所がなくなるので、そこには置けません。×にします。",
    ],
    board: ["aaPPb", "accPb", "ddccb"],
    lit: ["P"],
    marks: ["1,2", "0,4"],
  },
  "count-2": {
    name: "2色の数え上げ",
    title: "2色が2行に収まったら",
    body: [
      "ピンクとティールのエリアは、どちらも上の2行の中にあります。この2行には、この2色のねこが1匹ずつ入ります。",
      "2行がこの2色で埋まるので、上の2行のほかの色のマスは×です。行と色を入れ替えても使えます。",
    ],
    board: ["PPQQQ", "PcQdd", "ccedd", "ceeed"],
    lit: ["P", "Q"],
    marks: ["1,1", "1,3", "1,4"],
  },
  "count-n": {
    name: "3色以上の数え上げ",
    title: "N色がN行に収まったら",
    body: [
      "ピンク・ティール・オレンジの3色は、上の3行の中にしかありません。3行に3匹なので、この3行はこの3色で埋まります。",
      "上の3行のほかの色のマスは×です。4色が4行、5色が5行でも同じです。",
    ],
    board: ["PPQQRR", "PcQRRR", "PccRee", "cceeee"],
    lit: ["P", "Q", "R"],
    marks: ["1,1", "2,1", "2,2", "2,4", "2,5"],
  },
};

export function TechniqueIntro({ techniques, onClose }: { techniques: readonly IntroTechnique[]; onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const technique = techniques[index] ?? techniques[0];
  if (!technique) return null;
  const lesson = LESSONS[technique];
  const last = index >= techniques.length - 1;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#3d302c]/35 p-3 sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="technique-title"
        data-testid="technique-intro"
        data-technique={technique}
        className="w-full max-w-md rounded-[28px] bg-[#fff7f4] p-4 shadow-[0_16px_40px_rgba(61,48,44,0.18)]"
      >
        <p className="text-xs font-black tracking-[0.14em] text-[#c98a2b]">新しい手筋：{lesson.name}</p>
        <h2 id="technique-title" className="mt-1 text-lg font-black text-[#3d302c]">
          {lesson.title}
        </h2>
        <LessonBoard lesson={lesson} />
        <div className="mt-3 max-h-[30vh] space-y-1.5 overflow-y-auto text-sm leading-6 text-[#7a635c]">
          {lesson.body.map((line) => (
            <p key={line}>{line}</p>
          ))}
          <p className="text-xs font-bold text-[#a07a5f]">迷ったらヒントを押すと、この問題で使う場所が光ります。</p>
        </div>
        {techniques.length > 1 ? (
          <div className="mt-3 flex justify-center gap-1.5">
            {techniques.map((item, dot) => (
              <span key={item} className={`h-1.5 w-1.5 rounded-full ${dot === index ? "bg-[#3d302c]" : "bg-[#e7dacf]"}`} />
            ))}
          </div>
        ) : null}
        <button
          type="button"
          data-testid="technique-next"
          className="mt-3 h-11 w-full rounded-full bg-[#3d302c] text-sm font-black text-white"
          onClick={() => (last ? onClose() : setIndex((value) => value + 1))}
        >
          {last ? "やってみる" : "次の手筋"}
        </button>
      </div>
    </div>
  );
}

function LessonBoard({ lesson }: { lesson: Lesson }) {
  const rows = lesson.board.length;
  const cols = lesson.board[0]?.length ?? 0;
  const lit = new Set(lesson.lit);
  const marks = new Set(lesson.marks);
  return (
    <div className="mt-3 flex justify-center rounded-2xl bg-white p-3">
      <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${cols}, 2rem)` }} aria-hidden="true">
        {Array.from({ length: rows * cols }, (_, cell) => {
          const row = Math.floor(cell / cols);
          const col = cell % cols;
          const letter = lesson.board[row]?.[col] ?? "a";
          const on = lit.has(letter) || lit.has(`r${row}`);
          const marked = marks.has(`${row},${col}`);
          return (
            <span
              key={cell}
              className="flex h-8 w-8 items-center justify-center rounded-[7px]"
              style={{
                backgroundColor: COLORS[letter] ?? "#ddd",
                opacity: on || marked ? 1 : 0.4,
                boxShadow: on ? "inset 0 0 0 2px rgba(255,255,255,0.95)" : undefined,
              }}
            >
              {marked ? <MarkX /> : null}
            </span>
          );
        })}
      </div>
    </div>
  );
}
