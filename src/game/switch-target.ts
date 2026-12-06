import type { PuzzleMeta } from "./catalog.ts";

export type SwitchChoice = {
  cleared: number;
  total: number;
  id: string | null;
  locked: boolean;
  reason: string | null;
};

export function lockReason(step: number): string {
  return `レベル ${step}はまだロックされています。10問クリアするごとに、次の10問が開きます。`;
}

/** First uncleared puzzle in a chapter, or the last one played when all are cleared. */
export function switchChoice(input: {
  metas: readonly PuzzleMeta[];
  clearedIds: ReadonlySet<string>;
  /** Ladder steps 1..openSteps are open. */
  openSteps: number;
  lastPlayedId: string | null;
}): SwitchChoice {
  const metas = [...input.metas].sort((a, b) => a.step - b.step);
  const total = metas.length;
  const cleared = metas.filter((meta) => input.clearedIds.has(meta.id)).length;
  const base = { cleared, total };
  const uncleared = metas.find((meta) => !input.clearedIds.has(meta.id));
  const remembered = input.lastPlayedId ? metas.find((meta) => meta.id === input.lastPlayedId) : undefined;
  const target = uncleared ?? remembered ?? metas[metas.length - 1];
  if (!target) return { ...base, id: null, locked: true, reason: "この章にはまだ問題がありません。" };
  const open = target.step <= input.openSteps || input.clearedIds.has(target.id);
  if (!open) return { ...base, id: null, locked: true, reason: lockReason(target.step) };
  return { ...base, id: target.id, locked: false, reason: null };
}
