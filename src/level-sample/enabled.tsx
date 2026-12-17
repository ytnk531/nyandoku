import { useRef, useState, type ReactNode } from "react";
import scores from "../data/level-scores.json";
import summaryData from "../data/feedback-summary.json";
import { extraEntry } from "../game/extra-index.ts";
import type { Tier } from "../game/rate.ts";
import { useReducedMotion } from "../components/useReducedMotion.ts";
import type { LevelChoice, LevelSamplerProps } from "./types.ts";

export const SAMPLE_LEVELS = true;

const TIER_LABEL: Record<Tier, string> = {
  singles: "単独",
  lock: "1列そろい",
  contra: "仮定",
  nested: "二段",
  unsolved: "未解決",
};

type Score = { difficulty: number; substance: number; tier: Tier; fun?: number };
const TABLE = scores as Record<string, Score>;

/** level-scores.json holds the technique chapters; 番外 boards keep theirs in extra-index.ts (all "contra"). */
function scoreOf(id: string): Score | undefined {
  const extra = extraEntry(id);
  return TABLE[id] ?? (extra ? { difficulty: extra.difficulty, substance: extra.difficulty, tier: "contra", fun: extra.fun } : undefined);
}

export function LevelSampler({ title, levels, currentId, clearedIds, ratingOf, onEditRating, editing, onPick }: LevelSamplerProps): ReactNode {
  const min = levels[0]?.level ?? 1;
  const max = levels.at(-1)?.level ?? 1;
  const current = levels.find((level) => level.id === currentId)?.level ?? min;
  const [jump, setJump] = useState(current);
  const listRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  function scrollTo(level: number) {
    const node = listRef.current?.querySelector(`[data-level="${level}"]`);
    node?.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
  }

  function choose(level: number) {
    const next = levels.find((item) => item.level === level);
    if (next) onPick(next);
  }

  return (
    <div data-testid="sample-list">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-black">{title}</h2>
        <p className="rounded-full bg-[#e5f6ea] px-2.5 py-1 text-xs font-black text-[#23735a]" data-testid="unlocked-count">
          {levels.length}/{levels.length} 解放済み
        </p>
      </div>
      <div className="mb-3 rounded-2xl bg-[#fff7f4] px-3 py-3 ring-1 ring-[#f0e4dc]">
        <div className="flex items-center gap-2">
          <label htmlFor="level-jump" className="text-xs font-black text-[#7a635c]">
            レベル
          </label>
          <input
            id="level-jump"
            data-testid="level-jump"
            type="number"
            inputMode="numeric"
            min={min}
            max={max}
            value={jump}
            onChange={(event) => setJump(clampLevel(Number(event.target.value), min, max))}
            className="h-10 w-20 rounded-full bg-white text-center text-sm font-black text-[#3d302c] ring-1 ring-[#e7dacf]"
          />
          <button type="button" data-testid="level-move" className="h-10 rounded-full bg-white px-3 text-xs font-black text-[#3d302c] ring-1 ring-[#e7dacf]" onClick={() => scrollTo(jump)}>
            移動
          </button>
          <button type="button" data-testid="level-open" className="h-10 flex-1 rounded-full bg-[#3d302c] text-xs font-black text-white" onClick={() => choose(jump)}>
            開く
          </button>
        </div>
        <input
          data-testid="level-slider"
          type="range"
          min={min}
          max={max}
          value={jump}
          aria-label="レベルの位置"
          onChange={(event) => {
            const level = clampLevel(Number(event.target.value), min, max);
            setJump(level);
            scrollTo(level);
          }}
          className="mt-3 w-full accent-[#3d302c]"
        />
        <p className="mt-1 text-center text-[11px] font-bold text-[#6f5a53]" data-testid="level-band">
          {bandLabel(jump)}
        </p>
      </div>
      {editing}
      <div ref={listRef} className="max-h-[52vh] space-y-1.5 overflow-y-auto pr-1">
        {levels.map((level) => (
          <LevelRow
            key={level.id}
            level={level}
            current={level.id === currentId}
            cleared={clearedIds.has(level.id)}
            rating={ratingOf?.(level.id) ?? null}
            summary={summaryLabel(level.id)}
            onEdit={onEditRating}
            onPick={onPick}
          />
        ))}
      </div>
    </div>
  );
}

function LevelRow({
  level,
  current,
  cleared,
  rating,
  summary,
  onEdit,
  onPick,
}: {
  level: LevelChoice;
  current: boolean;
  cleared: boolean;
  rating: "good" | "ok" | "bad" | null;
  summary: string | null;
  onEdit?: (id: string) => void;
  onPick: (puzzle: LevelChoice) => void;
}) {
  const score = scoreOf(level.id);
  const tier = score ? TIER_LABEL[score.tier] : "—";
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        data-testid={`level-${level.id}`}
        data-level={level.level}
        data-locked="false"
        data-tier={score?.tier ?? ""}
        data-difficulty={score?.difficulty ?? ""}
        data-substance={score?.substance ?? ""}
        data-fun={score?.fun ?? ""}
        aria-current={current ? "true" : undefined}
        className={`grid w-full grid-cols-[2.6rem_1fr_1fr_3.4rem] items-center rounded-2xl px-2 py-2 text-left text-xs font-black ${
          current ? "bg-[#3d302c] text-white" : "bg-[#fff7f4] text-[#3d302c] ring-1 ring-[#f0e4dc]"
        }`}
        onClick={() => onPick(level)}
      >
        <span className="leading-none">
          <span className="block text-base">{level.level}</span>
          <span className="block text-[10px] opacity-75" data-testid={`level-size-${level.id}`}>
            {level.size}×{level.size}
          </span>
        </span>
        <span>難 {score?.difficulty ?? "–"}</span>
        <span title="ねこ心拍（覚えている楽しさの予測）">楽 {score?.fun ?? "–"}</span>
        <span className="text-right">{tier}</span>
        {cleared ? <span className="sr-only">クリア済み</span> : null}
        {summary ? <span className="sr-only">みんなの評価 {summary}</span> : null}
      </button>
      {rating && onEdit ? (
        <button type="button" data-testid={`rating-mark-${level.id}`} className="h-8 shrink-0 rounded-full bg-white px-2 text-[10px] font-black ring-1 ring-[#e7dacf]" onClick={() => onEdit(level.id)}>
          {rating === "good" ? "GOOD" : rating === "bad" ? "BAD" : "ふつう"}
        </button>
      ) : null}
      {summary ? <span className="shrink-0 text-[10px] font-black text-[#6f5a53]">{summary}</span> : null}
    </div>
  );
}

function summaryLabel(id: string): string | null {
  const row = (summaryData as Record<string, { good?: number; ok?: number; bad?: number }>)[id];
  if (!row) return null;
  const total = (row.good ?? 0) + (row.ok ?? 0) + (row.bad ?? 0);
  if (total <= 0) return null;
  return `高${row.good ?? 0}`;
}

function clampLevel(level: number, min: number, max: number): number {
  if (!Number.isFinite(level)) return min;
  return Math.min(max, Math.max(min, Math.trunc(level)));
}

function bandLabel(level: number): string {
  const start = Math.floor((level - 1) / 50) * 50 + 1;
  return `${start}–${start + 49}`;
}
