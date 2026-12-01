import { DIFFICULTY_LABEL, type Puzzle } from "../game/types.ts";
import { formatTime } from "../game/rules.ts";
import { CatFace } from "./CatFace.tsx";
import { Button } from "./ui/button.tsx";

type WinScreenProps = {
  puzzle: Puzzle;
  elapsedMs: number;
  hintsUsed: number;
  hasNext: boolean;
  onNext: () => void;
  onRetry: () => void;
  onHome: () => void;
};

export function WinScreen({ puzzle, elapsedMs, hintsUsed, hasNext, onNext, onRetry, onHome }: WinScreenProps) {
  return (
    <main
      data-testid="win-screen"
      className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))]"
    >
      <div className="relative flex flex-1 flex-col items-center justify-center text-center">
        <div className="confetti pointer-events-none" aria-hidden="true">
          {Array.from({ length: 8 }, (_, index) => (
            <span key={index} style={{ left: `${8 + index * 11}%`, animationDelay: `${index * 0.12}s` }} />
          ))}
        </div>
        <div className="flex h-36 w-36 items-center justify-center rounded-[2.5rem] bg-white shadow-sm">
          <CatFace className="h-28 w-28" />
        </div>
        <p className="mt-6 text-sm font-bold text-[#2f8f86]">
          {DIFFICULTY_LABEL[puzzle.difficulty]}
          {puzzle.level > 0 ? ` · レベル ${puzzle.level}` : ""}
        </p>
        <h1 className="mt-1 text-4xl font-bold">クリア</h1>
        <p className="mt-2 text-sm leading-6 text-[#5c463f]">ねこたちは、ぶつからずに居場所を見つけました。</p>
        <dl className="mt-6 grid w-full grid-cols-2 gap-3">
          <div className="rounded-3xl bg-white px-3 py-4">
            <dt className="text-xs font-bold text-[#8a6b60]">タイム</dt>
            <dd data-testid="win-time" className="mt-1 text-2xl font-bold tabular-nums">
              {formatTime(elapsedMs)}
            </dd>
          </div>
          <div className="rounded-3xl bg-white px-3 py-4">
            <dt className="text-xs font-bold text-[#8a6b60]">ヒント</dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums">{hintsUsed}</dd>
          </div>
        </dl>
      </div>
      <div className="grid gap-2">
        {hasNext ? (
          <Button data-testid="next-level" size="touch" onClick={onNext}>
            つぎのレベル
          </Button>
        ) : null}
        <Button variant="outline" size="touch" onClick={onRetry}>
          もういちど
        </Button>
        <Button variant="ghost" size="touch" onClick={onHome}>
          ホームへ
        </Button>
      </div>
    </main>
  );
}
