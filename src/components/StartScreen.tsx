import { useEffect, useState } from "react";
import { counts, puzzleById, puzzlesFor } from "../game/catalog.ts";
import { DIFFICULTY_LABEL, type Difficulty, type Puzzle } from "../game/types.ts";
import type { SaveFile } from "../storage.ts";
import { CatFace } from "./CatFace.tsx";
import { LevelDialog } from "./LevelDialog.tsx";
import { Button } from "./ui/button.tsx";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
};

type StartScreenProps = {
  save: SaveFile;
  onPlay: (puzzle: Puzzle) => void;
  onRules: () => void;
  onSettings: () => void;
};

const BLURBS: Record<Difficulty, { size: string; text: string }> = {
  normal: { size: "5×5", text: "ねこが1匹、最初から眠っています。行と色を消していけば解けます。" },
  hard: { size: "6×6", text: "エリアの形が入り組みます。色が1つの行にそろう手も使います。" },
  ultra: { size: "7×7", text: "最初にねこはいません。仮定して、行き止まりを消す問題です。" },
};

export function StartScreen({ save, onPlay, onRules, onSettings }: StartScreenProps) {
  const [levelsFor, setLevelsFor] = useState<Difficulty | null>(null);
  const [install, setInstall] = useState<BeforeInstallPromptEvent | null>(null);
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    ("standalone" in navigator && Boolean((navigator as Navigator & { standalone?: boolean }).standalone));
  const total = counts();
  const resume = resumePuzzle(save);

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstall(event as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  function clearedCount(difficulty: Difficulty): number {
    return puzzlesFor(difficulty).filter((puzzle) => save.cleared[puzzle.id]).length;
  }

  return (
    <main data-testid="start-screen" className="mx-auto min-h-dvh w-full max-w-[480px] px-4 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <div className="flex items-center justify-between">
        <p className="text-sm font-bold text-[#8a6b60]">ねこのロジックパズル</p>
        <Button variant="ghost" className="h-11 px-3" onClick={onSettings}>
          設定
        </Button>
      </div>
      <div className="mt-1 flex items-center gap-3">
        <div className="flex h-16 w-16 items-center justify-center rounded-[1.4rem] bg-white shadow-sm">
          <CatFace className="h-14 w-14" />
        </div>
        <div>
          <h1 className="text-3xl font-bold tracking-tight">にゃんどく</h1>
          <p className="mt-0.5 text-sm leading-5 text-[#5c463f]">行・列・色エリアに、ねこは1匹だけ。</p>
        </div>
      </div>

      {resume ? (
        <Button data-testid="continue" className="mt-6 w-full" size="touch" onClick={() => onPlay(resume.puzzle)}>
          つづきから · {DIFFICULTY_LABEL[resume.puzzle.difficulty]} レベル {resume.puzzle.level || "ランダム"}
        </Button>
      ) : null}

      <div className="mt-4 grid gap-2.5">
        {(["normal", "hard", "ultra"] as const).map((difficulty) => (
          <section key={difficulty} className="rounded-3xl bg-white px-4 py-3 shadow-sm">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-xl font-bold">{DIFFICULTY_LABEL[difficulty]}</h2>
              <p className="text-sm font-bold text-[#8a6b60]">
                {BLURBS[difficulty].size} · {clearedCount(difficulty)}/{total[difficulty]}
              </p>
            </div>
            <p className="mt-1 text-sm leading-6 text-[#5c463f]">{BLURBS[difficulty].text}</p>
            <div className="mt-3 grid grid-cols-[1fr_auto] gap-2">
              <Button data-testid={`play-${difficulty}`} size="touch" onClick={() => onPlay(firstOpen(save, difficulty))}>
                あそぶ
              </Button>
              <Button variant="outline" size="touch" onClick={() => setLevelsFor(difficulty)}>
                レベル
              </Button>
            </div>
          </section>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <Button variant="outline" size="touch" data-testid="rules" onClick={onRules}>
          遊び方
        </Button>
        {install && !standalone ? (
          <Button
            variant="sea"
            size="touch"
            onClick={() => {
              void install.prompt();
              setInstall(null);
            }}
          >
            ホームに追加
          </Button>
        ) : (
          <Button variant="outline" size="touch" onClick={onSettings}>
            表示の設定
          </Button>
        )}
      </div>
      {!standalone ? (
        <p className="mt-3 text-center text-xs leading-5 text-[#8a6b60]">
          Androidのメニューから「ホーム画面に追加」すると、通信がなくても遊べます。
        </p>
      ) : (
        <p className="mt-4 text-center text-xs leading-5 text-[#8a6b60]">この端末に保存して、オフラインでも遊べます。</p>
      )}

      <LevelDialog
        key={levelsFor ?? "closed"}
        open={levelsFor !== null}
        onOpenChange={(open) => {
          if (!open) setLevelsFor(null);
        }}
        save={save}
        initial={levelsFor ?? "normal"}
        onPlay={onPlay}
      />
    </main>
  );
}

function firstOpen(save: SaveFile, difficulty: Difficulty): Puzzle {
  const levels = puzzlesFor(difficulty);
  return levels.find((puzzle) => !save.cleared[puzzle.id]) ?? levels[0]!;
}

function resumePuzzle(save: SaveFile): { puzzle: Puzzle } | null {
  if (!save.lastPuzzleId) return null;
  const builtin = puzzleById(save.lastPuzzleId);
  if (builtin) return { puzzle: builtin };
  const custom = save.games[save.lastPuzzleId]?.custom;
  if (custom && custom.regions.length === custom.size * custom.size) return { puzzle: custom };
  return null;
}
