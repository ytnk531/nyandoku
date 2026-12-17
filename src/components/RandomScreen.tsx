import { Check, ChevronRight, Lock, Play, Shuffle } from "lucide-react";
import { useState } from "react";
import { CHAPTER_LABEL, type Chapter } from "../game/chapters.ts";
import { firstStep } from "../game/catalog.ts";
import { effectiveDay, listedBoards, parseRandomId, RANDOM_PER_DAY, RANDOM_POINTS, RANDOM_TIERS, randomLeft, type RandomTier } from "../game/random-pool.ts";
import { openSteps } from "../progress.ts";
import { boardProgress, type SaveFile } from "../storage.ts";
import { ScreenHeader } from "./ScreenHeader.tsx";

const NOTE: Record<RandomTier, string> = {
  attack: "8×8・9×9。ひと工夫いる盤",
  pair: "8×8・9×9。じっくり考える盤",
  group: "9×9・10×10。手ごわい盤",
};

/**
 * ランダム: up to 10 new boards a day, drawn from boards built and scored like the early levels of
 * a chapter. Each one is kept here until it is solved.
 */
export function RandomScreen({ save, today, pool, onBack, onDraw, onOpen }: { save: SaveFile; today: string; pool: Record<RandomTier, number> | null; onBack: () => void; onDraw: (tier: RandomTier) => void; onOpen: (id: string) => void }) {
  const steps = openSteps(save);
  const tiers = RANDOM_TIERS.filter((tier) => (pool?.[tier] ?? 0) > 0);
  const open = tiers.filter((tier) => firstStep(tier as Chapter) <= steps);
  const [tier, setTier] = useState<RandomTier>(() => (open.includes("pair") ? "pair" : (open.at(-1) ?? "pair")));
  const [busy, setBusy] = useState(false);
  const day = effectiveDay(save.random, today);
  const left = randomLeft(save.random, day);
  const boards = listedBoards(save.random, day);
  const canDraw = left > 0 && open.includes(tier) && !busy;
  return (
    <main data-testid="random-screen" className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] text-[#8d5e4a]">
      <ScreenHeader backLabel="ホーム" onBack={onBack}>
        <h1 className="text-lg font-black leading-none whitespace-nowrap">ランダム</h1>
      </ScreenHeader>
      <p className="mt-3 px-1 text-sm leading-6 font-bold text-[#7a635c]">レベルと同じものさしで選んだ盤から、1日{RANDOM_PER_DAY}問まで出せます。</p>

      {pool === null ? (
        <p className="mt-4 px-1 text-sm font-bold text-[#7a635c]" aria-busy="true">
          読み込み中…
        </p>
      ) : (
        <>
          <div role="radiogroup" aria-label="むずかしさ" className="mt-4 grid gap-2">
            {tiers.map((item) => {
              const locked = !open.includes(item);
              const chosen = item === tier;
              return (
                <button
                  key={item}
                  type="button"
                  role="radio"
                  aria-checked={chosen}
                  data-testid={`random-tier-${item}`}
                  disabled={locked}
                  className={`flex min-h-14 w-full min-w-0 items-center gap-3 rounded-[20px] px-4 py-1.5 text-left shadow-[0_4px_12px_rgba(120,80,60,0.08)] disabled:opacity-60 ${chosen ? "bg-[#fff1ea] ring-2 ring-[#e07a5f]" : "bg-white"}`}
                  onClick={() => setTier(item)}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-base leading-tight font-black">{CHAPTER_LABEL[item as Chapter]}</span>
                    <span className="block text-xs font-bold">{locked ? `レベル${firstStep(item as Chapter)}まで進むと遊べます` : `${NOTE[item]}・クリア +${RANDOM_POINTS[item]}`}</span>
                  </span>
                  {locked ? <Lock className="h-4 w-4 shrink-0" aria-label="ロック中" /> : null}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            data-testid="random-draw"
            disabled={!canDraw}
            className="mt-4 flex w-full items-center gap-3 rounded-[24px] bg-[#8d5e4a] px-5 py-4 text-left text-white shadow-[0_10px_24px_rgba(120,80,60,0.22)] disabled:bg-[#b9a197] disabled:shadow-none"
            onClick={() => {
              // One tap, one board: a double tap must not use two of today's draws.
              setBusy(true);
              onDraw(tier);
            }}
          >
            <Shuffle className="h-7 w-7 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block text-xl font-black leading-tight">{left > 0 ? "新しい問題を出す" : "今日の分はおしまい"}</span>
              <span className="block text-sm font-bold opacity-90" data-testid="random-left">
                {left > 0 ? `今日はあと${left}問` : "また明日、新しく10問出せます"}
              </span>
            </span>
          </button>
          {open.length === 0 ? <p className="mt-2 px-1 text-xs font-bold text-[#7a635c]">レベルを進めると遊べるようになります。</p> : null}

          {boards.length > 0 ? (
            <>
              <h2 className="mt-6 mb-2 px-1 text-sm font-black">出した問題</h2>
              <ol data-testid="random-list" className="grid gap-2">
                {boards.map(([id, entry]) => {
                  const draw = parseRandomId(id);
                  const progress = boardProgress(save, { id, hash: id });
                  return (
                    <li key={id}>
                      <button
                        type="button"
                        data-testid="random-board"
                        data-cleared={entry.clearedAt ? "true" : "false"}
                        className="flex min-h-12 w-full min-w-0 items-center gap-3 rounded-[20px] bg-white px-4 py-1.5 text-left shadow-[0_4px_12px_rgba(120,80,60,0.08)]"
                        onClick={() => onOpen(id)}
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#fff1ea] text-sm font-black tabular-nums" aria-hidden="true">
                          {entry.clearedAt ? <Check className="h-4 w-4 text-[#23735a]" /> : <Play className="h-3.5 w-3.5 fill-current" />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm leading-tight font-black">
                            {draw ? CHAPTER_LABEL[draw.tier as Chapter] : "ランダム"}
                            {entry.day === day ? "" : `・${entry.day.slice(5).replace("-", "/")}`}
                          </span>
                          <span className="block text-xs font-bold">{entry.clearedAt ? "クリア済み" : progress ? `ねこ ${progress.placed}/${progress.total}匹まで` : "まだ手をつけていない"}</span>
                        </span>
                        <ChevronRight className="h-5 w-5 shrink-0 opacity-60" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ol>
            </>
          ) : null}
        </>
      )}
    </main>
  );
}
