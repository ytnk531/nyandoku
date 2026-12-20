import { Bell, BookOpen, CalendarDays, Check, ChevronRight, Lightbulb, Lock, Play, Settings as Gear, Shuffle, Trophy } from "lucide-react";
import { useState, type ReactNode } from "react";
import { CHAPTER_LABEL, chapterNumber, type Chapter } from "../game/chapters.ts";
import { dayKey, streak } from "../game/daily.ts";
import { effectiveDay, randomLeft } from "../game/random-pool.ts";
import { CHAPTERS, continueTarget, progressFor } from "../progress.ts";
import { AWAY_DAYS, boardProgress, daysAway, type SaveFile } from "../storage.ts";
import { CatFace, PawPrint } from "./CatFace.tsx";
import { useSaveKept } from "../save-health.ts";
import { SaveTrouble } from "./SaveTrouble.tsx";
import type { ReleaseNote } from "../release/notes.ts";

type HomeScreenProps = {
  save: SaveFile;
  onContinue: (id: string) => void;
  onDaily: () => void;
  /** ランダム: up to 10 new boards a day. */
  onRandom?: () => void;
  onChapter: (chapter: Chapter) => void;
  onRoom: () => void;
  onRules: () => void;
  onTechniques: () => void;
  onRanking: () => void;
  onSettings: () => void;
  /** The newest note not read yet. Small notes wait here instead of opening by themselves. */
  newNote?: ReleaseNote | null;
  onNote?: (note: ReleaseNote) => void;
};

/** The first screen: carry on with one tap, or pick a chapter to see its levels. */
export function HomeScreen({ save, onContinue, onDaily, onRandom, onChapter, onRoom, onRules, onTechniques, onRanking, onSettings, newNote = null, onNote }: HomeScreenProps) {
  const target = continueTarget(save);
  // An unfinished board pulls harder when it shows how far it got.
  const progress = target && !target.fresh ? boardProgress(save, target.meta) : null;
  const today = dayKey(new Date());
  const dailyDone = Boolean(save.daily[today]?.clearedAt);
  const days = streak(save.daily, today);
  // Back after a few days away: today's puzzle is the gentle way back in, before the ladder.
  const [away] = useState(() => daysAway(save, new Date()) >= AWAY_DAYS);
  const kept = useSaveKept();
  const randomToday = randomLeft(save.random, effectiveDay(save.random, today));
  return (
    <main data-testid="home-screen" className="relative mx-auto flex min-h-dvh w-full max-w-[560px] flex-col justify-center px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] text-[#8d5e4a]">
      {newNote && onNote ? (
        // A quiet corner pill: small notes wait here instead of opening over the screen. It sits in the
        // empty corner beside the cat, so it costs home no height on short phones.
        <button
          type="button"
          data-testid="news"
          aria-label={`お知らせ: ${newNote.title}`}
          className="absolute top-[max(0.75rem,env(safe-area-inset-top))] right-4 flex min-h-11 items-center gap-1.5 rounded-full bg-white px-3 text-xs font-black text-[#23735a] shadow-[0_4px_12px_rgba(120,80,60,0.08)]"
          onClick={() => onNote(newNote)}
        >
          <span className="relative">
            <Bell className="h-4 w-4" aria-hidden="true" />
            <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-[#e07a5f]" aria-hidden="true" />
          </span>
          お知らせ
        </button>
      ) : null}
      <div className="flex flex-col items-center">
        {/* The save notice takes the room of a smaller cat, so home still fits a 720px-tall window. The margin is
            the room a collar hangs below the chin (placement OVERFLOW, 16% of the cat). */}
        <CatFace mood="smile" className={kept ? "mb-3 h-20 w-20 [@media(max-height:700px)]:mb-2 [@media(max-height:700px)]:h-12 [@media(max-height:700px)]:w-12" : "mb-2 h-12 w-12 [@media(max-height:700px)]:hidden"} sizes="80px" />
        <h1 className={`mt-1 font-black tracking-wide ${kept ? "text-3xl [@media(max-height:700px)]:text-2xl" : "text-2xl"}`}>にゃんどく</h1>
      </div>
      <SaveTrouble short className="mt-1.5" />

      {target ? (
        <button
          type="button"
          data-testid="continue"
          className="mt-6 [@media(max-height:700px)]:mt-4 flex w-full items-center gap-3 rounded-[24px] bg-[#8d5e4a] px-5 py-4 [@media(max-height:700px)]:py-3 text-left text-white shadow-[0_10px_24px_rgba(120,80,60,0.22)]"
          onClick={() => onContinue(target.meta.id)}
        >
          <Play className="h-7 w-7 shrink-0 fill-current" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block text-xl font-black leading-tight">{target.fresh ? "はじめる" : "つづきから"}</span>
            <span className="block text-sm font-bold opacity-90" data-testid="continue-level">
              レベル {target.meta.step}・{progress ? `ねこ ${progress.placed}/${progress.total}匹まで` : `第${chapterNumber(target.meta.chapter)}章`}
            </span>
          </span>
        </button>
      ) : null}

      <button
        type="button"
        data-testid="daily"
        data-done={dailyDone ? "true" : "false"}
        // Not solved yet today: a warm ring and a filled badge, so it stands out next to the ladder.
        className={`mt-3 [@media(max-height:700px)]:mt-2 flex w-full min-w-0 items-center gap-3 rounded-[20px] px-4 py-3 [@media(max-height:700px)]:py-2 text-left shadow-[0_4px_12px_rgba(120,80,60,0.08)] ${dailyDone ? "bg-white" : "bg-[#fffaf6] ring-2 ring-[#e07a5f]"}`}
        onClick={onDaily}
      >
        <span className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${dailyDone ? "bg-[#fff1ea]" : "bg-[#e07a5f]"}`} aria-hidden="true">
          {dailyDone ? <Check className="h-5 w-5 text-[#23735a]" /> : <CalendarDays className="h-5 w-5 text-white" />}
          {dailyDone ? null : <span data-testid="daily-dot" className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-[#b84f33] ring-2 ring-[#fffaf6]" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-base leading-tight font-black">今日の1問</span>
          <span className="block text-xs font-bold" data-testid="daily-note">
            {dailyDone ? `クリア済み・連続${days}日` : days > 0 ? `連続${days}日・今日の分がまだです` : away ? "おかえりなさい。まずはこの1問でひと息" : "毎日かわる、ひと息つける1問"}
          </span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 opacity-60" aria-hidden="true" />
      </button>

      {onRandom ? (
        // One slim line: home has to fit a 640px-tall phone with everything on it.
        <button
          type="button"
          data-testid="random"
          className="mt-2 [@media(max-height:700px)]:mt-1.5 flex min-h-11 w-full min-w-0 items-center gap-3 rounded-[20px] bg-white px-4 py-1 text-left shadow-[0_4px_12px_rgba(120,80,60,0.08)]"
          onClick={onRandom}
        >
          <Shuffle className="ml-2 h-5 w-5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1 text-base leading-tight font-black">
            ランダム
            <span className="ml-2 text-xs font-bold" data-testid="random-note">
              {randomToday > 0 ? `今日あと${randomToday}問` : "今日の分はおしまい"}
            </span>
          </span>
          <ChevronRight className="h-5 w-5 shrink-0 opacity-60" aria-hidden="true" />
        </button>
      ) : null}

      {/* On a short phone the heading stays for screen readers only, so five chapters, ランダム and the tools fit 640px. */}
      <h2 className="mt-7 [@media(max-height:700px)]:mt-3 mb-2 px-1 text-sm font-black [@media(max-height:700px)]:sr-only">章からえらぶ</h2>
      {/* Five chapters since 番外: on a short phone the rows tighten so the tools below stay on screen. */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-2 [@media(max-height:860px)]:gap-1.5">
        {CHAPTERS.map((chapter) => {
          const { choice, levels } = progressFor(save, chapter);
          const first = levels[0]?.step ?? 0;
          const last = levels.at(-1)?.step ?? 0;
          return (
            <button
              key={chapter}
              type="button"
              data-testid={`home-chapter-${chapter}`}
              data-locked={choice.locked ? "true" : "false"}
              className="flex min-h-14 w-full min-w-0 items-center gap-3 rounded-[20px] bg-white px-4 py-1.5 text-left shadow-[0_4px_12px_rgba(120,80,60,0.08)] [@media(max-height:860px)]:min-h-11 [@media(max-height:860px)]:py-0.5"
              onClick={() => onChapter(chapter)}
            >
              {/* Chapter numbers, level ranges and totals come with the app's data (e2e/long-values.ts); cleared never passes total. */}
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#fff1ea] text-sm font-black tabular-nums" aria-hidden="true" data-digits="shipped">
                {chapterNumber(chapter)}
              </span>
              <span className="min-w-0 flex-1" data-digits="shipped">
                <span className="block text-base leading-tight font-black">
                  <span className="sr-only">第{chapterNumber(chapter)}章 </span>
                  {CHAPTER_LABEL[chapter]}
                </span>
                <span className="block text-xs font-bold">
                  レベル {first}〜{last}
                </span>
              </span>
              {choice.locked && choice.cleared === 0 ? (
                <Lock className="h-4 w-4 shrink-0" aria-label="ロック中" />
              ) : (
                <span className="shrink-0 text-sm font-black whitespace-nowrap tabular-nums" data-testid={`chapter-progress-${chapter}`} data-digits="shipped">
                  {choice.cleared}/{choice.total}
                </span>
              )}
              <ChevronRight className="h-5 w-5 shrink-0 opacity-60" aria-hidden="true" />
            </button>
          );
        })}
      </div>

      <div className="mt-6 [@media(max-height:700px)]:mt-3 grid grid-cols-[repeat(auto-fit,minmax(3.6rem,1fr))] gap-1.5">
        {/* The points get the whole top line and the paw sits by the label: a player deep in 番外 has
            5-digit points (the full ladder pays ~54,000), and paw + 5 digits overflowed a 360px phone's tile. */}
        <HomeTool label="ねこ部屋" labelIcon={<PawPrint className="h-3.5 w-3.5 shrink-0 text-[#e07a5f]" aria-hidden="true" />} testId="cat-room-open" onClick={onRoom}>
          <span data-testid="paw-points" className="text-base leading-5 font-black tabular-nums">
            {save.wallet.points}
          </span>
        </HomeTool>
        <HomeTool label="遊び方" testId="rules" onClick={onRules}>
          <BookOpen className="h-5 w-5" aria-hidden="true" />
        </HomeTool>
        <HomeTool label="手筋集" testId="techniques" onClick={onTechniques}>
          <Lightbulb className="h-5 w-5" aria-hidden="true" />
        </HomeTool>
        <HomeTool label="ランキング" testId="ranking" onClick={onRanking}>
          <Trophy className="h-5 w-5" aria-hidden="true" />
        </HomeTool>
        <HomeTool label="設定" testId="settings" onClick={onSettings}>
          <Gear className="h-5 w-5" aria-hidden="true" />
        </HomeTool>
      </div>

    </main>
  );
}

function HomeTool({ label, labelIcon, testId, onClick, children }: { label: string; labelIcon?: ReactNode; testId: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      data-testid={testId}
      className="flex min-h-16 flex-col items-center justify-center gap-1 rounded-[20px] bg-white text-[#8d5e4a] shadow-[0_4px_12px_rgba(120,80,60,0.08)]"
      onClick={onClick}
    >
      {children}
      <span className="flex items-center gap-0.5 text-xs font-black whitespace-nowrap max-[24rem]:text-[11px] max-[24rem]:tracking-tighter">
        {labelIcon}
        {label}
      </span>
    </button>
  );
}
