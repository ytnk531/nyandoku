import { Lock } from "lucide-react";
import { useState, type ReactNode } from "react";
import { LevelSampler, SAMPLE_LEVELS } from "@nyandoku/level-sample";
import { DIFFICULTY_LABEL, type Difficulty } from "../game/types.ts";
import { DIFFICULTIES, progressFor, saveRating } from "../progress.ts";
import { lastPlayedId, ratingFor, stablePuzzleId, type RatingValue, type SaveFile } from "../storage.ts";
import { RatingBar } from "./RatingBar.tsx";
import { ScreenHeader } from "./ScreenHeader.tsx";

type LevelsScreenProps = {
  difficulty: Difficulty;
  save: SaveFile;
  onBack: () => void;
  onDifficulty: (difficulty: Difficulty) => void;
  onPick: (id: string) => void;
  onRated: () => void;
};

export function LevelsScreen({ difficulty, save, onBack, onDifficulty, onPick, onRated }: LevelsScreenProps) {
  const [lockNote, setLockNote] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const { levels, clearedIds, openCount } = progressFor(save, difficulty);
  const currentId = lastPlayedId(save, difficulty) ?? "";
  const editing = editingId ? <LevelRating puzzleId={editingId} save={save} onRated={onRated} /> : null;

  return (
    <main data-testid="levels-screen" className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <ScreenHeader backLabel="ホーム" onBack={onBack}>
        <h1 className="text-lg font-black leading-none whitespace-nowrap">レベル一覧</h1>
      </ScreenHeader>
      <DifficultyTabs
        current={difficulty}
        onPick={(next) => {
          setLockNote(null);
          setEditingId(null);
          onDifficulty(next);
        }}
      />
      {SAMPLE_LEVELS ? (
        <LevelSampler
          difficulty={difficulty}
          levels={levels}
          currentId={currentId}
          clearedIds={clearedIds}
          ratingOf={(id) => ratingFor(save, id)?.rating ?? null}
          onEditRating={setEditingId}
          editing={editing}
          onPick={(next) => onPick(next.id)}
        />
      ) : (
        <LevelGrid
          difficulty={difficulty}
          levels={levels}
          currentId={currentId}
          clearedIds={clearedIds}
          unlocked={openCount}
          lockNote={lockNote}
          ratingOf={(id) => ratingFor(save, id)?.rating ?? null}
          onEditRating={setEditingId}
          editing={editing}
          onPick={(next) => {
            if (next.level > openCount) {
              setLockNote(`レベル ${next.level}はまだロックされています。10問クリアするごとに、次の10問が開きます。`);
              return;
            }
            onPick(next.id);
          }}
        />
      )}
    </main>
  );
}

function DifficultyTabs({ current, onPick }: { current: Difficulty; onPick: (difficulty: Difficulty) => void }) {
  return (
    <div role="tablist" aria-label="難易度" className="mt-4 mb-3 grid grid-cols-3 gap-1 rounded-full bg-white p-1 shadow-[0_4px_12px_rgba(120,80,60,0.08)]">
      {DIFFICULTIES.map((difficulty) => {
        const selected = current === difficulty;
        return (
          <button
            key={difficulty}
            type="button"
            role="tab"
            data-testid={`mode-${difficulty}`}
            aria-selected={selected}
            className={`min-h-11 rounded-full px-2 text-sm font-black ${selected ? "bg-[#8d5e4a] text-white" : "text-[#8d5e4a]"}`}
            onClick={() => {
              if (!selected) onPick(difficulty);
            }}
          >
            {DIFFICULTY_LABEL[difficulty]}
          </button>
        );
      })}
    </div>
  );
}

function LevelRating({ puzzleId, save, onRated }: { puzzleId: string; save: SaveFile; onRated: () => void }) {
  const rating = ratingFor(save, puzzleId);
  const best = save.progress.cleared[stablePuzzleId(puzzleId)]?.bestMs ?? null;
  return (
    <div className="mb-3 rounded-2xl bg-[#fff7f4] p-2 ring-1 ring-[#f0e4dc]">
      <RatingBar
        value={rating?.rating ?? null}
        reasons={rating?.reasons ?? []}
        text={rating?.text ?? ""}
        onRate={(next) => saveRating(puzzleId, { rating: next, reasons: [] }, best, null, onRated)}
        onReasons={(reasons) => saveRating(puzzleId, { reasons }, best, null, onRated)}
        onText={(text) => saveRating(puzzleId, { text }, best, null, onRated)}
      />
    </div>
  );
}

function LevelGrid({
  difficulty,
  levels,
  currentId,
  clearedIds,
  unlocked,
  lockNote,
  ratingOf,
  onEditRating,
  editing,
  onPick,
}: {
  difficulty: Difficulty;
  levels: { id: string; level: number }[];
  currentId: string;
  clearedIds: Set<string>;
  unlocked: number;
  lockNote: string | null;
  ratingOf?: (id: string) => RatingValue | null;
  onEditRating?: (id: string) => void;
  editing?: ReactNode;
  onPick: (puzzle: { id: string; level: number }) => void;
}) {
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-black">{DIFFICULTY_LABEL[difficulty]}レベル</h2>
        <p className="rounded-full bg-[#e5f6ea] px-2.5 py-1 text-xs font-black text-[#23735a]" data-testid="unlocked-count">
          {unlocked}/{levels.length} 解放済み
        </p>
      </div>
      {lockNote ? (
        <p className="mb-3 text-center text-sm font-bold text-[#b14b5c]" data-testid="lock-message">
          {lockNote}
        </p>
      ) : null}
      {editing}
      <div>
        <div className="grid grid-cols-5 gap-2">
          {levels.map((level) => {
            const current = level.id === currentId;
            const cleared = clearedIds.has(level.id);
            const locked = level.level > unlocked;
            const rating = ratingOf?.(level.id) ?? null;
            return (
              <div key={level.id} className="relative">
                <button
                  type="button"
                  data-testid={`level-${level.id}`}
                  data-locked={locked ? "true" : "false"}
                  aria-current={current ? "true" : undefined}
                  className={`flex h-12 w-full items-center justify-center rounded-2xl text-sm font-black ${
                    locked
                      ? "bg-[#f6f1ee] text-[#b7a59d]"
                      : current
                        ? "bg-[#3d302c] text-white"
                        : cleared
                          ? "bg-[#e5f6ea] text-[#23735a] ring-1 ring-[#cfe9d7]"
                          : "bg-[#fff7f4] text-[#3d302c] ring-1 ring-[#f0e4dc]"
                  }`}
                  onClick={() => onPick(level)}
                >
                  <span className="flex flex-col items-center leading-none">
                    <span>{level.level}</span>
                    {locked ? <Lock className="mt-0.5 h-3 w-3" aria-hidden="true" /> : null}
                  </span>
                  {cleared ? <span className="sr-only">クリア済み</span> : null}
                  {locked ? <span className="sr-only">ロック</span> : null}
                </button>
                {rating && onEditRating ? (
                  <button
                    type="button"
                    data-testid={`rating-mark-${level.id}`}
                    className="absolute top-0.5 right-0.5 h-4 min-w-4 rounded-full bg-white px-0.5 text-[8px] leading-4 font-black text-[#3d302c]"
                    onClick={() => onEditRating(level.id)}
                  >
                    {rating === "good" ? "G" : rating === "bad" ? "B" : "ふ"}
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

