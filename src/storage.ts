import { STORAGE_KEY } from "./env.ts";
import { CATALOG, LEGACY_MAP, type PuzzleMeta } from "./game/catalog.ts";
import type { CellUser, Puzzle } from "./game/types.ts";

export { STORAGE_KEY };

export type Settings = {
  shade: boolean;
  conflicts: boolean;
  vibrate: boolean;
  sound: boolean;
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
  version: 2;
  settings: Settings;
  lastPuzzleId: string | null;
  games: Record<string, GameRecord>;
  cleared: Record<string, ClearRecord>;
};

type StoredSave = {
  version?: number;
  settings?: Partial<Settings>;
  lastPuzzleId?: string | null;
  games?: Record<string, GameRecord>;
  cleared?: Record<string, ClearRecord>;
};

export const DEFAULT_SETTINGS: Settings = {
  shade: true,
  conflicts: true,
  vibrate: true,
  sound: true,
};

export function emptySave(): SaveFile {
  return {
    version: 2,
    settings: { ...DEFAULT_SETTINGS },
    lastPuzzleId: null,
    games: {},
    cleared: {},
  };
}

/** Map a version-1 save onto the current catalog. Ids that no longer exist are dropped. */
export function migrateSave(
  stored: StoredSave,
  legacyMap: Record<string, string> = LEGACY_MAP,
  metas: readonly Pick<PuzzleMeta, "id" | "hash">[] = CATALOG,
): SaveFile {
  const base = emptySave();
  const settings = { ...DEFAULT_SETTINGS, ...stored.settings };
  if (stored.version === 2) {
    return {
      version: 2,
      settings,
      lastPuzzleId: typeof stored.lastPuzzleId === "string" ? stored.lastPuzzleId : null,
      games: stored.games ?? {},
      cleared: stored.cleared ?? {},
    };
  }
  if (stored.version !== 1) return { ...base, settings };
  const hashToId = new Map(metas.map((meta) => [meta.hash, meta.id]));
  const remap = (id: string): string | null => {
    const hash = legacyMap[id];
    if (!hash) return null;
    return hashToId.get(hash) ?? null;
  };
  const cleared: Record<string, ClearRecord> = {};
  for (const [id, record] of Object.entries(stored.cleared ?? {})) {
    const next = remap(id);
    if (!next || !record) continue;
    const previous = cleared[next];
    if (!previous || record.elapsedMs < previous.elapsedMs) cleared[next] = record;
  }
  const games: Record<string, GameRecord> = {};
  for (const [id, game] of Object.entries(stored.games ?? {})) {
    const next = remap(id);
    if (!next || !game || games[next]) continue;
    games[next] = { ...game, puzzleId: next };
  }
  const last = typeof stored.lastPuzzleId === "string" ? remap(stored.lastPuzzleId) : null;
  return { version: 2, settings, lastPuzzleId: last, games, cleared };
}

export function freshUser(size: number): CellUser[] {
  return Array.from({ length: size * size }, () => "empty");
}

export function loadSave(): SaveFile {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptySave();
    const parsed = JSON.parse(raw) as StoredSave;
    const migrated = migrateSave(parsed);
    if (parsed.version !== 2) writeSave(migrated);
    return migrated;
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
