import indexData from "../data/catalog-index.json";
import legacyData from "../data/legacy-map.json";
import type { Difficulty, Puzzle } from "./types.ts";

export type PuzzleMeta = {
  id: string;
  difficulty: Difficulty;
  level: number;
  size: number;
  hash: string;
};

export const CATALOG = indexData as PuzzleMeta[];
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
  const job = importPack(difficulty).then((list) => {
    const sorted = [...list].sort((a, b) => a.level - b.level);
    packs.set(difficulty, sorted);
    pending.delete(difficulty);
    return sorted;
  });
  pending.set(difficulty, job);
  return job;
}

export function puzzleById(id: string): Puzzle | undefined {
  for (const pack of packs.values()) {
    const found = pack.find((puzzle) => puzzle.id === id);
    if (found) return found;
  }
  return undefined;
}

export function nextPuzzle(puzzle: Puzzle): Puzzle | undefined {
  const meta = metasFor(puzzle.difficulty).find((item) => item.level === puzzle.level + 1);
  return meta ? puzzleById(meta.id) : undefined;
}

/** First 10 levels are open. Every 10 clears opens the next 10. */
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
