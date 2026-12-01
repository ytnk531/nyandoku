import type { CellUser, Puzzle } from "./game/types.ts";

export const STORAGE_KEY = "nyandoku-save-v1";

export type Settings = {
  shade: boolean;
  conflicts: boolean;
  vibrate: boolean;
};

export type Change = {
  index: number;
  prev: CellUser;
  next: CellUser;
};

export type GameRecord = {
  puzzleId: string;
  custom?: Puzzle;
  user: CellUser[];
  history: Change[][];
  elapsedMs: number;
  timerActive: boolean;
  hintsUsed: number;
};

export type ClearRecord = {
  elapsedMs: number;
  hintsUsed: number;
};

export type SaveFile = {
  version: 1;
  settings: Settings;
  lastPuzzleId: string | null;
  games: Record<string, GameRecord>;
  cleared: Record<string, ClearRecord>;
};

export const DEFAULT_SETTINGS: Settings = {
  shade: true,
  conflicts: true,
  vibrate: true,
};

export function emptySave(): SaveFile {
  return {
    version: 1,
    settings: { ...DEFAULT_SETTINGS },
    lastPuzzleId: null,
    games: {},
    cleared: {},
  };
}

export function freshUser(size: number): CellUser[] {
  return Array.from({ length: size * size }, () => "empty");
}

export function loadSave(): SaveFile {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptySave();
    const parsed = JSON.parse(raw) as Partial<SaveFile>;
    if (parsed.version !== 1) return emptySave();
    return {
      version: 1,
      settings: { ...DEFAULT_SETTINGS, ...parsed.settings },
      lastPuzzleId: typeof parsed.lastPuzzleId === "string" ? parsed.lastPuzzleId : null,
      games: parsed.games ?? {},
      cleared: parsed.cleared ?? {},
    };
  } catch {
    return emptySave();
  }
}

export function writeSave(save: SaveFile): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
}

export function updateSave(mutate: (save: SaveFile) => void): SaveFile {
  const save = loadSave();
  mutate(save);
  writeSave(save);
  return save;
}

export function resetStoredGame(puzzle: Puzzle): void {
  updateSave((save) => {
    save.games[puzzle.id] = {
      puzzleId: puzzle.id,
      custom: puzzle.id.startsWith("random-") ? puzzle : undefined,
      user: freshUser(puzzle.size),
      history: [],
      elapsedMs: 0,
      timerActive: false,
      hintsUsed: 0,
    };
    save.lastPuzzleId = puzzle.id;
  });
}

export function recordFor(save: SaveFile, puzzle: Puzzle): GameRecord {
  const existing = save.games[puzzle.id];
  if (existing && existing.user.length === puzzle.size * puzzle.size) return existing;
  return {
    puzzleId: puzzle.id,
    custom: puzzle.id.startsWith("random-") ? puzzle : undefined,
    user: freshUser(puzzle.size),
    history: [],
    elapsedMs: 0,
    timerActive: false,
    hintsUsed: 0,
  };
}
