import { INTRO_TECHNIQUES } from "../game/technique-intro.ts";
import { LessonBoard } from "./LessonBoard.tsx";
import { ScreenHeader } from "./ScreenHeader.tsx";
import { LESSONS } from "./technique-lessons.ts";

/**
 * 手筋集: every technique lesson on one page, easiest first, to read again at any time.
 * Techniques the player has not met in a puzzle yet are listed too, with a tag that says so.
 */
export function TechniquesScreen({ seen, onBack }: { seen: readonly string[]; onBack: () => void }) {
  return (
    <main data-testid="techniques-screen" className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <ScreenHeader backLabel="ホーム" onBack={onBack}>
        <h1 className="text-lg font-black leading-none whitespace-nowrap">手筋集</h1>
      </ScreenHeader>
      <p className="mt-3 px-1 text-sm leading-6 font-bold text-[#7a635c]">
        明るいマスが目のつけどころ、×が手筋で消せるマスです。迷ったら、問題の中でヒントを押すと使う場所が光ります。
      </p>
      <ol className="mt-3 grid gap-3">
        {INTRO_TECHNIQUES.map((technique, index) => {
          const lesson = LESSONS[technique];
          const met = seen.includes(technique);
          return (
            <li
              key={technique}
              data-testid="technique-entry"
              data-technique={technique}
              aria-labelledby={`technique-${technique}`}
              className="rounded-[24px] bg-[#fff7f4] p-4 shadow-[0_4px_12px_rgba(120,80,60,0.08)]"
            >
              <p className="flex items-center gap-2 text-xs font-black tracking-[0.14em] text-[#94621a]">
                <span>
                  手筋{index + 1}：{lesson.name}
                </span>
                {met ? null : (
                  <span data-testid="technique-unmet" className="rounded-full bg-[#f1e4da] px-2 py-0.5 text-[11px] tracking-normal text-[#7f5a3f]">
                    まだ出てきていません
                  </span>
                )}
              </p>
              <h2 id={`technique-${technique}`} className="mt-1 text-lg font-black text-[#3d302c]">
                {lesson.title}
              </h2>
              <LessonBoard lesson={lesson} />
              <div className="mt-3 space-y-1.5 text-sm leading-6 text-[#7a635c]">
                {lesson.body.map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </div>
              <p data-testid="technique-find" className="mt-2 rounded-[16px] bg-white px-3 py-2 text-sm leading-6 text-[#7a635c]">
                <span className="font-black text-[#94621a]">探し方　</span>
                {lesson.find}
              </p>
            </li>
          );
        })}
      </ol>
    </main>
  );
}
