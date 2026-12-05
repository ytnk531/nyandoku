import type { PuzzleMeta } from "./catalog.ts";

export type SwitchChoice = {
  cleared: number;
  total: number;
  id: string | null;
  locked: boolean;
  reason: string | null;
};

/** First uncleared puzzle in a difficulty, or the last one played when all are cleared. */
export function switchChoice(input: {
  metas: readonly PuzzleMeta[];
  clearedIds: ReadonlySet<string>;
  openCount: number;
  lastPlayedId: string | null;
}): SwitchChoice {
  const metas = [...input.metas].sort((a, b) => a.level - b.level);
  const total = metas.length;
  const cleared = metas.filter((meta) => input.clearedIds.has(meta.id)).length;
  const base = { cleared, total };
  if (total === 0 || input.openCount <= 0) {
    return { ...base, id: null, locked: true, reason: "この難易度はまだ解放されていません。" };
  }
  const uncleared = metas.find((meta) => !input.clearedIds.has(meta.id));
  const remembered = input.lastPlayedId ? metas.find((meta) => meta.id === input.lastPlayedId) : undefined;
  const target = uncleared ?? remembered ?? metas[metas.length - 1];
  if (!target || target.level > input.openCount) {
    const level = target?.level ?? 1;
    return {
      ...base,
      id: null,
      locked: true,
      reason: `レベル ${level}はまだロックされています。10問クリアするごとに、次の10問が開きます。`,
    };
  }
  return { ...base, id: target.id, locked: false, reason: null };
}
