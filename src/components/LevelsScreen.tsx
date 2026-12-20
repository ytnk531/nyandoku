import { Check, Crown, Lock } from "lucide-react";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { LevelSampler, SAMPLE_LEVELS } from "@nyandoku/level-sample";
import { CHAPTER_LABEL, CHAPTER_NOTE, CHAPTER_SHORT, chapterNumber, type Chapter } from "../game/chapters.ts";
import { roundOf } from "../game/loops.ts";
import { lockReason } from "../game/switch-target.ts";
import { CHAPTERS, progressFor, saveRating } from "../progress.ts";
import { ratingFor, stablePuzzleId, type RatingValue, type SaveFile } from "../storage.ts";
import { RatingBar } from "./RatingBar.tsx";
import { ScreenHeader } from "./ScreenHeader.tsx";

type LevelsScreenProps = {
  chapter: Chapter;
  save: SaveFile;
  onBack: () => void;
  onChapter: (chapter: Chapter) => void;
  onPick: (id: string) => void;
  onRated: () => void;
};

export function LevelsScreen({ chapter, save, onBack, onChapter, onPick, onRated }: LevelsScreenProps) {
  const [lockNote, setLockNote] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const { levels, clearedIds, openSteps } = progressFor(save, chapter);
  const currentId = save.lastPuzzleId ?? "";
  const choices = levels.map((meta) => ({ id: meta.id, level: meta.step, size: meta.size }));
  const title = `第${chapterNumber(chapter)}章 ${CHAPTER_LABEL[chapter]}`;
  // Closing takes away the focused とじる button: hand focus back to the level's rating mark.
  function closeEditing(id: string) {
    setEditingId(null);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-testid="rating-mark-${id}"]`)?.focus());
  }
  // Escape closes the rating panel too (unless a dialog is open: Escape is the dialog's).
  useEffect(() => {
    if (!editingId) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("[role='dialog']")) return;
      setEditingId(null);
      requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-testid="rating-mark-${editingId}"]`)?.focus());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editingId]);
  const editingStep = choices.find((choice) => choice.id === editingId)?.level ?? null;
  const editing = editingId ? <LevelRating puzzleId={editingId} step={editingStep} save={save} onRated={onRated} onClose={() => closeEditing(editingId)} /> : null;

  return (
    <main data-testid="levels-screen" className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <ScreenHeader backLabel="ホーム" onBack={onBack}>
        <h1 className="text-lg font-black leading-none whitespace-nowrap">レベル一覧</h1>
      </ScreenHeader>
      <ChapterTabs
        current={chapter}
        onPick={(next) => {
          setLockNote(null);
          setEditingId(null);
          onChapter(next);
        }}
      />
      {SAMPLE_LEVELS ? (
        <LevelSampler
          title={title}
          levels={choices}
          currentId={currentId}
          clearedIds={clearedIds}
          ratingOf={(id) => ratingFor(save, id)?.rating ?? null}
          onEditRating={setEditingId}
          editing={editing}
          onPick={(next) => onPick(next.id)}
        />
      ) : (
        <LevelGrid
          title={title}
          note={CHAPTER_NOTE[chapter]}
          levels={choices}
          currentId={currentId}
          clearedIds={clearedIds}
          openSteps={openSteps}
          lockNote={lockNote}
          ratingOf={(id) => ratingFor(save, id)?.rating ?? null}
          onEditRating={setEditingId}
          editing={editing}
          onPick={(next) => {
            if (next.level > openSteps && !clearedIds.has(next.id)) {
              setLockNote(lockReason(next.level));
              return;
            }
            onPick(next.id);
          }}
        />
      )}
    </main>
  );
}

function ChapterTabs({ current, onPick }: { current: Chapter; onPick: (chapter: Chapter) => void }) {
  return (
    <div role="tablist" aria-label="章" className="mt-4 mb-3 grid grid-cols-[repeat(5,minmax(max-content,1fr))] gap-1 rounded-full bg-white p-1 shadow-[0_4px_12px_rgba(120,80,60,0.08)]">
      {CHAPTERS.map((chapter) => {
        const selected = current === chapter;
        return (
          <button
            key={chapter}
            type="button"
            role="tab"
            data-testid={`chapter-${chapter}`}
            aria-selected={selected}
            aria-label={`第${chapterNumber(chapter)}章 ${CHAPTER_LABEL[chapter]}`}
            className={`min-h-11 rounded-full px-1 text-sm font-black whitespace-nowrap ${selected ? "bg-[#8d5e4a] text-white" : "text-[#8d5e4a]"}`}
            onClick={() => {
              if (!selected) onPick(chapter);
            }}
          >
            {CHAPTER_SHORT[chapter]}
          </button>
        );
      })}
    </div>
  );
}

function LevelRating({ puzzleId, step, save, onRated, onClose }: { puzzleId: string; step: number | null; save: SaveFile; onRated: () => void; onClose: () => void }) {
  const rating = ratingFor(save, puzzleId);
  const best = save.progress.cleared[stablePuzzleId(puzzleId)]?.bestMs ?? null;
  return (
    <div data-testid="level-rating" className="mb-3 rounded-2xl bg-[#fff7f4] p-2 ring-1 ring-[#f0e4dc]">
      <div className="mb-1 flex items-center justify-between gap-2">
        <h3 className="min-w-0 px-1 text-sm font-black text-[#3d302c]">{step === null ? "評価を直す" : `レベル${step}の評価を直す`}</h3>
        <button type="button" data-testid="level-rating-close" className="h-8 shrink-0 rounded-full bg-white px-3 text-xs font-black text-[#8d5e4a] ring-1 ring-[#eadfd8]" onClick={onClose}>
          とじる
        </button>
      </div>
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
  title,
  note,
  levels,
  currentId,
  clearedIds,
  openSteps,
  lockNote,
  ratingOf,
  onEditRating,
  editing,
  onPick,
}: {
  title: string;
  note: string;
  /** `level` is the ladder step. */
  levels: { id: string; level: number; size: number }[];
  currentId: string;
  clearedIds: Set<string>;
  openSteps: number;
  lockNote: string | null;
  ratingOf?: (id: string) => RatingValue | null;
  onEditRating?: (id: string) => void;
  editing?: ReactNode;
  onPick: (puzzle: { id: string; level: number }) => void;
}) {
  const isLocked = (level: { id: string; level: number }) => level.level > openSteps && !clearedIds.has(level.id);
  const open = levels.filter((level) => !isLocked(level)).length;
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-black">{title}</h2>
          <p className="text-xs font-bold" data-testid="chapter-note">
            {note}
          </p>
        </div>
        <p className="shrink-0 rounded-full bg-[#e5f6ea] px-2.5 py-1 text-xs font-black text-[#23735a]" data-testid="unlocked-count">
          {open}/{levels.length} 解放済み
        </p>
      </div>
      <ChapterBar cleared={levels.filter((level) => clearedIds.has(level.id)).length} total={levels.length} />
      {/* Always in the page, so screen readers announce the note when a locked level is tapped. */}
      <div role="status">
        {lockNote ? (
          <p className="mb-3 text-center text-sm font-bold text-[#b14b5c]" data-testid="lock-message">
            {lockNote}
          </p>
        ) : null}
      </div>
      {editing}
      <div>
        {/* Fewer across on narrow screens (five from 22.5rem, four from 18.75rem): a done boss tile's check, crown and "11×11" overflowed a fifth of a 320px phone, of 390px at 150% text, and a quarter of 280px. */}
        <div className="grid grid-cols-3 gap-2 min-[18.75rem]:grid-cols-4 min-[22.5rem]:grid-cols-5">
          {levels.map((level) => {
            const current = level.id === currentId;
            const cleared = clearedIds.has(level.id);
            const locked = isLocked(level);
            const rating = ratingOf?.(level.id) ?? null;
            const round = roundOf(level.level);
            return (
              <Fragment key={level.id}>
                {round?.position === 1 ? <RoundHeader round={round.round} length={round.length} levels={levels} at={level.level} clearedIds={clearedIds} /> : null}
                <div className="flex flex-col gap-1">
                  <button
                    type="button"
                    data-testid={`level-${level.id}`}
                    data-level={level.level}
                    data-locked={locked ? "true" : "false"}
                    aria-current={current ? "true" : undefined}
                    className={`flex h-14 w-full items-center justify-center rounded-2xl font-black ${
                      locked
                        ? "bg-[#f6f1ee] text-[#6f5d55]"
                        : current
                          ? "bg-[#3d302c] text-white"
                          : cleared
                            ? "bg-[#e5f6ea] text-[#23735a] ring-1 ring-[#cfe9d7]"
                            : "bg-[#fff7f4] text-[#3d302c] ring-1 ring-[#f0e4dc]"
                    }`}
                    onClick={() => onPick(level)}
                  >
                    {/* Level number and board size come with the app's data, not the player's (e2e/long-values.ts). */}
                    <span className="flex flex-col items-center leading-none" data-digits="shipped">
                      <span className="text-base">{level.level}</span>
                      <span className="mt-1 flex items-center gap-0.5 text-[10px]" data-testid={`level-size-${level.id}`}>
                        {locked ? <Lock className="h-2.5 w-2.5" aria-hidden="true" /> : cleared ? <Check data-testid="level-cleared-mark" className="h-2.5 w-2.5" strokeWidth={4} aria-hidden="true" /> : null}
                        {round?.boss ? <Crown data-testid="level-boss-mark" className="h-2.5 w-2.5" strokeWidth={3} aria-hidden="true" /> : null}
                        <span aria-hidden="true">
                          {level.size}×{level.size}
                        </span>
                      </span>
                    </span>
                    <span className="sr-only">
                      {level.size}×{level.size}マス
                    </span>
                    {round?.boss ? <span className="sr-only">この巡の大物</span> : null}
                    {cleared ? <span className="sr-only">クリア済み</span> : null}
                    {locked ? <span className="sr-only">ロック</span> : null}
                  </button>
                  {rating && onEditRating ? (
                    <button
                      type="button"
                      data-testid={`rating-mark-${level.id}`}
                      aria-label={`レベル${level.level}の評価「${rating === "good" ? "GOOD" : rating === "bad" ? "BAD" : "ふつう"}」を変える`}
                      className="h-6 w-full truncate rounded-full bg-white px-1 text-[10px] font-black text-[#3d302c] ring-1 ring-[#f0e4dc]"
                      onClick={() => onEditRating(level.id)}
                    >
                      {rating === "good" ? "GOOD" : rating === "bad" ? "BAD" : "ふつう"}
                    </button>
                  ) : null}
                </div>
              </Fragment>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** 番外 goes round in 20-level rounds (loops.ts): a full-width line opens each one. */
function RoundHeader({ round, length, levels, at, clearedIds }: { round: number; length: number; levels: { id: string; level: number }[]; at: number; clearedIds: Set<string> }) {
  const inRound = levels.filter((level) => level.level >= at && level.level < at + length);
  const cleared = inRound.filter((level) => clearedIds.has(level.id)).length;
  return (
    <h3 data-testid={`round-${round}`} className="col-span-full mt-2 flex items-center justify-between gap-2 border-b border-[#eadfd8] px-1 pb-1 text-sm font-black text-[#6b4f45]">
      <span>第{round}巡</span>
      <span className="text-xs">
        {cleared}/{inRound.length}
      </span>
    </h3>
  );
}

/** How much of the chapter is cleared: a bar that fills toward the chapter's end. */
function ChapterBar({ cleared, total }: { cleared: number; total: number }) {
  return (
    <div className="mb-3 flex items-center gap-2" data-testid="chapter-progress" data-cleared={cleared}>
      <div
        className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-[#eadfd9]"
        role="progressbar"
        aria-label="この章のクリア"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={cleared}
      >
        <div className="h-full rounded-full bg-[#5aa77f]" style={{ width: `${total ? (cleared / total) * 100 : 0}%` }} />
      </div>
      <p className="shrink-0 text-xs font-black text-[#6b4f45]">
        クリア {cleared}/{total}
      </p>
    </div>
  );
}
