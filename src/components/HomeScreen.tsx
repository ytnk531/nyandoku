import { BookOpen, ChevronRight, Flame, Lightbulb, Lock, Play, Settings as Gear } from "lucide-react";
import type { ReactNode } from "react";
import { DIFFICULTY_LABEL, type Difficulty } from "../game/types.ts";
import { continueTarget, DIFFICULTIES, progressFor } from "../progress.ts";
import type { SaveFile } from "../storage.ts";
import { CatFace, PawPrint } from "./CatFace.tsx";

type HomeScreenProps = {
  save: SaveFile;
  onContinue: (id: string) => void;
  onDifficulty: (difficulty: Difficulty) => void;
  onRoom: () => void;
  onRules: () => void;
  onTechniques: () => void;
  onSettings: () => void;
};

/** The first screen: carry on with one tap, or pick a difficulty to see its levels. */
export function HomeScreen({ save, onContinue, onDifficulty, onRoom, onRules, onTechniques, onSettings }: HomeScreenProps) {
  const target = continueTarget(save);
  return (
    <main data-testid="home-screen" className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col justify-center px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] text-[#8d5e4a]">
      <div className="flex flex-col items-center">
        <CatFace mood="smile" className="h-20 w-20" sizes="80px" />
        <h1 className="mt-1 text-3xl font-black tracking-wide">にゃんどく</h1>
      </div>

      {target ? (
        <button
          type="button"
          data-testid="continue"
          className="mt-6 flex w-full items-center gap-3 rounded-[24px] bg-[#8d5e4a] px-5 py-4 text-left text-white shadow-[0_10px_24px_rgba(120,80,60,0.22)]"
          onClick={() => onContinue(target.meta.id)}
        >
          <Play className="h-7 w-7 shrink-0 fill-current" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block text-xl font-black leading-tight">{target.fresh ? "はじめる" : "つづきから"}</span>
            <span className="block text-sm font-bold opacity-90" data-testid="continue-level">
              {DIFFICULTY_LABEL[target.meta.difficulty]} レベル {target.meta.level}
            </span>
          </span>
        </button>
      ) : null}

      <h2 className="mt-7 mb-2 px-1 text-sm font-black">難易度からえらぶ</h2>
      <div className="grid gap-2">
        {DIFFICULTIES.map((difficulty) => {
          const { choice } = progressFor(save, difficulty);
          return (
            <button
              key={difficulty}
              type="button"
              data-testid={`home-difficulty-${difficulty}`}
              data-locked={choice.locked ? "true" : "false"}
              className="flex min-h-14 w-full items-center gap-3 rounded-[20px] bg-white px-4 text-left shadow-[0_4px_12px_rgba(120,80,60,0.08)]"
              onClick={() => onDifficulty(difficulty)}
            >
              <Flame className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className="flex-1 text-base font-black">{DIFFICULTY_LABEL[difficulty]}</span>
              {choice.locked ? (
                <Lock className="h-4 w-4 shrink-0" aria-label="ロック中" />
              ) : (
                <span className="text-sm font-black tabular-nums" data-testid={`difficulty-progress-${difficulty}`}>
                  {choice.cleared}/{choice.total}
                </span>
              )}
              <ChevronRight className="h-5 w-5 shrink-0 opacity-60" aria-hidden="true" />
            </button>
          );
        })}
      </div>

      <div className="mt-6 grid grid-cols-4 gap-2">
        <HomeTool label="ねこ部屋" testId="cat-room-open" onClick={onRoom}>
          <span className="flex items-center gap-1">
            <PawPrint className="h-5 w-5 text-[#e07a5f]" />
            <span data-testid="paw-points" className="text-base font-black tabular-nums">
              {save.wallet.points}
            </span>
          </span>
        </HomeTool>
        <HomeTool label="遊び方" testId="rules" onClick={onRules}>
          <BookOpen className="h-5 w-5" aria-hidden="true" />
        </HomeTool>
        <HomeTool label="手筋集" testId="techniques" onClick={onTechniques}>
          <Lightbulb className="h-5 w-5" aria-hidden="true" />
        </HomeTool>
        <HomeTool label="設定" testId="settings" onClick={onSettings}>
          <Gear className="h-5 w-5" aria-hidden="true" />
        </HomeTool>
      </div>
    </main>
  );
}

function HomeTool({ label, testId, onClick, children }: { label: string; testId: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      data-testid={testId}
      className="flex min-h-16 flex-col items-center justify-center gap-1 rounded-[20px] bg-white text-[#8d5e4a] shadow-[0_4px_12px_rgba(120,80,60,0.08)]"
      onClick={onClick}
    >
      {children}
      <span className="text-xs font-black">{label}</span>
    </button>
  );
}
