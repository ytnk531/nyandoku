import indexData from "../data/catalog-index.json";
import ladderData from "../data/ladder.json";
import legacyData from "../data/legacy-map.json";
import { CHAPTERS, EXTRA2_FROM, EXTRA3_FROM, EXTRA_FROM, type Chapter } from "./chapters.ts";
import { EXTRA_ENTRIES } from "./extra-index.ts";
import { LOOP_FIRST_STEP, LOOP_NEW_FROM, loopIds } from "./loops.ts";
import type { Difficulty, Puzzle } from "./types.ts";

export type PuzzleMeta = {
  id: string;
  /** The pack the puzzle is stored in. Players no longer see it; the ladder below is what they see. */
  difficulty: Difficulty;
  /** Place inside its pack. */
  level: number;
  size: number;
  hash: string;
  /** The level number players see: its place on the one ladder, from 1. */
  step: number;
  chapter: Chapter;
};

type PackEntry = Omit<PuzzleMeta, "step" | "chapter">;
export type LadderEntry = { id: string; chapter: Chapter };

/**
 * ladder.json holds the technique chapters; 番外 follows in level order (extra-index.ts) up to
 * レベル1000, then レベル1001〜2000 go round in 20-level rounds (loops.ts). 番外 boards the rounds
 * leave out stay in the catalog off the ladder (step 0): clears and points on them are kept.
 */
function extraLadder(): LadderEntry[] {
  const technique = (ladderData as LadderEntry[]).length;
  const plain = EXTRA_ENTRIES.filter((entry) => entry.level < LOOP_NEW_FROM).map((entry) => ({ id: entry.id, chapter: "extra" as const }));
  const rounds = loopIds(EXTRA_ENTRIES);
  if (!rounds) return plain;
  const before = plain.slice(0, LOOP_FIRST_STEP - 1 - technique);
  return [...before, ...rounds.map((id) => ({ id, chapter: "extra" as const }))];
}
export const LADDER: LadderEntry[] = [...(ladderData as LadderEntry[]), ...extraLadder()];
const PLACE = new Map<string, { step: number; chapter: Chapter }>(LADDER.map((entry, index) => [entry.id, { step: index + 1, chapter: entry.chapter }]));
// 番外 boards the rounds leave out keep their chapter off the ladder (step 0): one opened before
// the rounds can still be finished, and counts as 番外.
for (const entry of EXTRA_ENTRIES) if (!PLACE.has(entry.id)) PLACE.set(entry.id, { step: 0, chapter: "extra" });

/** Every puzzle, with its place on the ladder (scripts/build-ladder.ts writes ladder.json). */
const PACK_ENTRIES: PackEntry[] = [
  ...(indexData as PackEntry[]),
  ...EXTRA_ENTRIES.map((entry) => ({ id: entry.id, difficulty: "normal" as const, level: entry.level, size: entry.size, hash: entry.hash })),
];
export const CATALOG: PuzzleMeta[] = PACK_ENTRIES.map((meta) => ({ ...meta, ...(PLACE.get(meta.id) ?? { step: 0, chapter: "intro" as const }) }));

/** All puzzles in ladder order. */
export const LADDER_METAS: PuzzleMeta[] = CATALOG.filter((meta) => meta.step > 0).sort((a, b) => a.step - b.step);

export function metasForChapter(chapter: Chapter): PuzzleMeta[] {
  return LADDER_METAS.filter((meta) => meta.chapter === chapter);
}

export function chapterOf(id: string): Chapter | null {
  return PLACE.get(id)?.chapter ?? null;
}

/** The level after this one on the ladder, across chapters. */
export function nextMeta(id: string): PuzzleMeta | undefined {
  const step = PLACE.get(id)?.step;
  return step ? LADDER_METAS[step] : undefined;
}

export function firstStep(chapter: Chapter): number {
  return metasForChapter(chapter)[0]?.step ?? Number.POSITIVE_INFINITY;
}

export { CHAPTERS };
export const LEGACY_MAP = legacyData as Record<string, string>;

const packs = new Map<Difficulty, Puzzle[]>();
const pending = new Map<Difficulty, Promise<Puzzle[]>>();

export function metasFor(difficulty: Difficulty): PuzzleMeta[] {
  return CATALOG.filter((puzzle) => puzzle.difficulty === difficulty).sort((a, b) => a.level - b.level);
}

export function counts(): Record<Difficulty, number> {
  return {
    normal: metasFor("normal").length,
    hard: metasFor("hard").length,
    ultra: metasFor("ultra").length,
  };
}

export function loadPack(difficulty: Difficulty): Promise<Puzzle[]> {
  const cached = packs.get(difficulty);
  if (cached) return Promise.resolve(cached);
  const existing = pending.get(difficulty);
  if (existing) return existing;
  const job = importPack(difficulty).then(
    (list) => {
      const sorted = [...list].sort((a, b) => a.level - b.level);
      packs.set(difficulty, sorted);
      pending.delete(difficulty);
      return sorted;
    },
    (error: unknown) => {
      // Forget the failure so the next attempt fetches again instead of replaying it.
      pending.delete(difficulty);
      throw error;
    },
  );
  pending.set(difficulty, job);
  return job;
}

export function puzzleById(id: string): Puzzle | undefined {
  for (const pack of [...packs.values(), ...extraPacks.values()]) {
    const found = pack.find((puzzle) => puzzle.id === id);
    if (found) return found;
  }
  return undefined;
}

/**
 * The 番外 boards sit in their own chunks (puzzles-extra.json up to normal-1055, then
 * puzzles-extra-2.json, and the rounds' new boards from normal-2056 in puzzles-extra-3.json), so a player on level 1 only waits for the 50-board normal pack.
 * Ids stay normal-201… in the normal pack's numbering.
 */
type ExtraPart = 1 | 2 | 3;
const extraPacks = new Map<ExtraPart, Puzzle[]>();
const extraPending = new Map<ExtraPart, Promise<Puzzle[]>>();

function importExtra(part: ExtraPart) {
  if (part === 1) return import("../data/puzzles-extra.json");
  if (part === 2) return import("../data/puzzles-extra-2.json");
  return import("../data/puzzles-extra-3.json");
}

function loadExtraPack(part: ExtraPart): Promise<Puzzle[]> {
  const cached = extraPacks.get(part);
  if (cached) return Promise.resolve(cached);
  const existing = extraPending.get(part);
  if (existing) return existing;
  const job = importExtra(part).then(
    (module) => {
      const list = module.default as Puzzle[];
      extraPacks.set(part, list);
      extraPending.delete(part);
      return list;
    },
    (error: unknown) => {
      extraPending.delete(part);
      throw error;
    },
  );
  extraPending.set(part, job);
  return job;
}

/** The board behind a catalog entry, from whichever chunk holds it. */
export async function loadPuzzle(meta: Pick<PuzzleMeta, "id" | "difficulty" | "level">): Promise<Puzzle | undefined> {
  const extra = meta.difficulty === "normal" && meta.level >= EXTRA_FROM;
  const pack = extra ? await loadExtraPack(meta.level >= EXTRA3_FROM ? 3 : meta.level >= EXTRA2_FROM ? 2 : 1) : await loadPack(meta.difficulty);
  return pack.find((puzzle) => puzzle.id === meta.id);
}

/** First 10 levels of the ladder are open. Every 10 clears opens the next 10. */
export function unlockedCount(total: number, completed: number): number {
  if (total <= 0) return 0;
  const done = Math.max(0, completed);
  return Math.min(total, 10 * (1 + Math.floor(done / 10)));
}

/** Staging and dev pass unlockAll so every level can be sampled. Production does not. */
export function openLevelCount(total: number, completed: number, unlockAll: boolean, floor = 0): number {
  if (unlockAll) return total;
  return Math.min(total, Math.max(unlockedCount(total, completed), Math.max(0, floor)));
}

async function importPack(difficulty: Difficulty): Promise<Puzzle[]> {
  if (difficulty === "normal") return (await import("../data/puzzles-normal.json")).default as Puzzle[];
  if (difficulty === "hard") return (await import("../data/puzzles-hard.json")).default as Puzzle[];
  return (await import("../data/puzzles-ultra.json")).default as Puzzle[];
}
