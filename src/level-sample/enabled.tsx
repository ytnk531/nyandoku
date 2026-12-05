import { useRef, useState, type ReactNode } from "react";
import scores from "../data/level-scores.json";
import type { Tier } from "../game/rate.ts";
import { DIFFICULTY_LABEL } from "../game/types.ts";
import { useReducedMotion } from "../components/useReducedMotion.ts";
import type { LevelChoice, LevelSamplerProps } from "./types.ts";

export const SAMPLE_LEVELS = true;

const TIER_LABEL: Record<Tier, string> = {
  singles: "単独",
  lock: "ロック",
  contra: "仮定",
  nested: "二段",
  unsolved: "未解決",
};

type Score = { difficulty: number; substance: number; tier: Tier };
const TABLE = scores as Record<string, Score>;

export function LevelSampler({ difficulty, levels, currentId, clearedIds, onPick }: LevelSamplerProps): ReactNode {
  const current = levels.find((level) => level.id === currentId)?.level ?? 1;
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
        <h2 className="text-sm font-black">{DIFFICULTY_LABEL[difficulty]}レベル</h2>
        <p className="rounded-full bg-[#e5f6ea] px-2.5 py-1 text-xs font-black text-[#2f8f6e]" data-testid="unlocked-count">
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
            min={1}
            max={levels.length}
            value={jump}
            onChange={(event) => setJump(clampLevel(Number(event.target.value), levels.length))}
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
          min={1}
          max={levels.length}
          value={jump}
          aria-label="レベルの位置"
          onChange={(event) => {
            const level = clampLevel(Number(event.target.value), levels.length);
            setJump(level);
            scrollTo(level);
          }}
          className="mt-3 w-full accent-[#3d302c]"
        />
        <p className="mt-1 text-center text-[11px] font-bold text-[#8b746d]" data-testid="level-band">
          {bandLabel(jump)}
        </p>
      </div>
      <div ref={listRef} className="max-h-[52vh] space-y-1.5 overflow-y-auto pr-1">
        {levels.map((level) => (
          <LevelRow key={level.id} level={level} current={level.id === currentId} cleared={clearedIds.has(level.id)} onPick={onPick} />
        ))}
      </div>
    </div>
  );
}

function LevelRow({
  level,
  current,
  cleared,
  onPick,
}: {
  level: LevelChoice;
  current: boolean;
  cleared: boolean;
  onPick: (puzzle: LevelChoice) => void;
}) {
  const score = TABLE[level.id];
  const tier = score ? TIER_LABEL[score.tier] : "—";
  return (
    <button
      type="button"
      data-testid={`level-${level.id}`}
      data-level={level.level}
      data-locked="false"
      data-tier={score?.tier ?? ""}
      data-difficulty={score?.difficulty ?? ""}
      data-substance={score?.substance ?? ""}
      aria-current={current ? "true" : undefined}
      className={`grid w-full grid-cols-[2.6rem_1fr_1fr_3.4rem] items-center rounded-2xl px-2 py-2 text-left text-xs font-black ${
        current ? "bg-[#3d302c] text-white" : "bg-[#fff7f4] text-[#3d302c] ring-1 ring-[#f0e4dc]"
      }`}
      onClick={() => onPick(level)}
    >
      <span className="text-base leading-none">{level.level}</span>
      <span>難 {score?.difficulty ?? "–"}</span>
      <span>解 {score?.substance ?? "–"}</span>
      <span className="text-right">{tier}</span>
      {cleared ? <span className="sr-only">クリア済み</span> : null}
    </button>
  );
}

function clampLevel(level: number, total: number): number {
  if (!Number.isFinite(level)) return 1;
  return Math.min(total, Math.max(1, Math.trunc(level)));
}

function bandLabel(level: number): string {
  const start = Math.floor((level - 1) / 50) * 50 + 1;
  return `${start}–${start + 49}`;
}
