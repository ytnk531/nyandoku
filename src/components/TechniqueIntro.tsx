import { useState } from "react";
import type { IntroTechnique } from "../game/technique-intro.ts";
import { LessonBoard } from "./LessonBoard.tsx";
import { LESSONS } from "./technique-lessons.ts";
import { Sheet, SheetTitle } from "./ui/sheet.tsx";

/** A short lesson shown the first time a puzzle needs a technique, one technique per page. */
export function TechniqueIntro({ techniques, onClose }: { techniques: readonly IntroTechnique[]; onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const technique = techniques[index] ?? techniques[0];
  if (!technique) return null;
  const lesson = LESSONS[technique];
  const last = index >= techniques.length - 1;

  return (
    <Sheet onClose={onClose} data-testid="technique-intro" data-technique={technique}>
        <p className="text-xs font-black tracking-[0.14em] text-[#94621a]">新しい手筋：{lesson.name}</p>
        <SheetTitle className="mt-1 text-lg font-black text-[#3d302c]">{lesson.title}</SheetTitle>
        <LessonBoard lesson={lesson} />
        <div className="mt-3 max-h-[30vh] space-y-1.5 overflow-y-auto text-sm leading-6 text-[#7a635c]">
          {lesson.body.map((line) => (
            <p key={line}>{line}</p>
          ))}
          <p className="text-xs font-bold text-[#7f5a3f]">迷ったらヒントを押すと、この問題で使う場所が光ります。手筋はホームの「手筋集」でいつでも読み返せます。</p>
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
    </Sheet>
  );
}
