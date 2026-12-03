import { useEffect, useState } from "react";
import { loadPack } from "../game/catalog.ts";
import { celebrationMarks, cheerOrder } from "../game/celebrate.ts";
import { primeCheerAudio } from "../game/cheer-audio.ts";
import { solutionIndexes } from "../game/rules.ts";
import type { Puzzle } from "../game/types.ts";
import { freshUser, type Settings } from "../storage.ts";
import { Board } from "./Board.tsx";
import { ClearCelebration } from "./ClearCelebration.tsx";
import { useCelebration } from "./useCelebration.ts";
import { useReducedMotion } from "./useReducedMotion.ts";

type ClearDemoProps = {
  settings: Settings;
  onSettings: (patch: Partial<Settings>) => void;
  onExit: () => void;
};

const LEVELS = [
  { id: "normal", label: "通常", puzzleId: "normal-1" },
  { id: "ultra", label: "超難問", puzzleId: "ultra-12" },
] as const;

export function ClearDemo({ settings, onSettings, onExit }: ClearDemoProps) {
  const [mode, setMode] = useState<(typeof LEVELS)[number]["id"]>("normal");
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [run, setRun] = useState(1);
  const [playing, setPlaying] = useState(true);
  const reduced = useReducedMotion();
  const selected = LEVELS.find((item) => item.id === mode) ?? LEVELS[0];

  useEffect(() => {
    let cancel = false;
    void loadPack(mode === "ultra" ? "ultra" : "normal").then((pack) => {
      if (cancel) return;
      const next = pack.find((item) => item.id === selected.puzzleId);
      if (next) setPuzzle(next);
    });
    return () => {
      cancel = true;
    };
  }, [mode, selected.puzzleId]);

  const cats = puzzle ? solutionIndexes(puzzle) : [];
  const marks = celebrationMarks(Math.max(cats.length, 1), reduced);
  const order = puzzle ? cheerOrder(puzzle.size, cats, null) : [];
  const cheer = useCelebration({
    playing: Boolean(puzzle) && playing,
    count: Math.max(cats.length, 1),
    sound: settings.sound,
    vibrate: settings.vibrate,
    reduced,
    nonce: run,
    onDone: () => setPlaying(false),
  });
  const smiled = new Set(order.filter((_, index) => cheer.elapsed >= (marks.hops[index] ?? 0)));
  const hopping = new Set(
    order.filter((_, index) => {
      const at = marks.hops[index] ?? 0;
      return cheer.elapsed >= at && cheer.elapsed < at + marks.hopMs;
    }),
  );

  function replay() {
    primeCheerAudio();
    setRun((value) => value + 1);
    setPlaying(true);
  }

  function choose(next: (typeof LEVELS)[number]["id"]) {
    primeCheerAudio();
    setMode(next);
    setPuzzle(null);
    setPlaying(true);
    setRun((value) => value + 1);
  }

  const user = puzzle ? solvedUser(puzzle) : [];

  return (
    <main data-testid="clear-demo" className="mx-auto min-h-dvh w-full max-w-[560px] px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-8">
      <h1 className="relative z-40 px-1 text-lg font-black">クリア演出</h1>
      <p className="relative z-40 mt-1 px-1 text-sm leading-6 text-[#7a635c]">最後の1匹を置いたあとの数秒です。盤面をタップすると飛ばせます。</p>
      <div className="relative z-40 mt-3 flex flex-wrap gap-2">
        {LEVELS.map((item) => (
          <button
            key={item.id}
            type="button"
            data-testid={`demo-${item.id}`}
            aria-pressed={mode === item.id}
            className={`h-10 rounded-full px-4 text-sm font-black ${mode === item.id ? "bg-[#3d302c] text-white" : "bg-white text-[#3d302c] ring-1 ring-[#e7dacf]"}`}
            onClick={() => choose(item.id)}
          >
            {item.label}
          </button>
        ))}
        <button type="button" data-testid="demo-again" className="h-10 rounded-full bg-[#2f8f6e] px-4 text-sm font-black text-white" onClick={replay}>
          もう一度
        </button>
      </div>
      <div className="relative z-40 mt-3 flex gap-2">
        <Toggle label="効果音" testId="demo-sound" pressed={settings.sound} onClick={() => onSettings({ sound: !settings.sound })} />
        <Toggle label="振動" testId="demo-vibrate" pressed={settings.vibrate} onClick={() => onSettings({ vibrate: !settings.vibrate })} />
      </div>
      <section className="mt-4 rounded-[28px] bg-white p-3 shadow-[0_10px_28px_rgba(78,64,55,0.08)]">
        {puzzle ? (
          <Board
            puzzle={puzzle}
            user={user}
            conflicts={new Set()}
            hintIndex={null}
            preview={new Set()}
            cheer={{ smiled, hopping }}
            onPointerDown={() => undefined}
            onPointerMove={() => undefined}
            onPointerUp={() => undefined}
            onPointerCancel={() => undefined}
          />
        ) : (
          <p className="py-16 text-center text-sm font-bold text-[#7a635c]">盤面を読み込んでいます。</p>
        )}
      </section>
      <button type="button" className="relative z-40 mt-4 h-11 w-full rounded-full bg-white text-sm font-black text-[#3d302c] ring-1 ring-[#e7dacf]" onClick={onExit}>
        問題に戻る
      </button>
      {playing && puzzle ? (
        <ClearCelebration
          key={run}
          elapsed={cheer.elapsed}
          burstAt={marks.burstAt}
          titleAt={marks.titleAt}
          fancy={puzzle.difficulty === "ultra"}
          reduced={reduced}
          seed={run + puzzle.size}
          onSkip={cheer.skip}
        />
      ) : null}
    </main>
  );
}

function Toggle({ label, testId, pressed, onClick }: { label: string; testId: string; pressed: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-pressed={pressed}
      className={`h-10 rounded-full px-4 text-sm font-black ${pressed ? "bg-[#fff7f4] text-[#3d302c] ring-1 ring-[#e7dacf]" : "bg-[#f3eeeb] text-[#8b746d]"}`}
      onClick={onClick}
    >
      {label} {pressed ? "オン" : "オフ"}
    </button>
  );
}

function solvedUser(puzzle: Puzzle) {
  const user = freshUser(puzzle.size);
  const given = new Set(puzzle.givens);
  for (const index of solutionIndexes(puzzle)) {
    if (!given.has(index)) user[index] = "cat";
  }
  return user;
}
