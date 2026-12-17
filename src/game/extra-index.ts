import extraData from "../data/extra-index.json";
import { EXTRA_FROM } from "./chapters.ts";

/**
 * The 番外 boards (normal-201…, scripts/gen/build-extra.ts) in one compact list, in level order
 * from EXTRA_FROM: "size.difficulty.fun" and, for the first batch only, ".hash". The list sits in
 * the entry chunk with the catalog, and the chapter grows toward 1000 levels, so it carries no
 * more than the level list, points and the dev level sample need.
 *
 * A board's catalog hash is its id unless the list names one: the ids are fresh (no catalog ever
 * used them) and a 番外 board is never rebuilt in place, so the id already names one board for
 * good. The first 100 went out with a short digest (canonical.ts shortHash) and keep it, so their
 * clears stay where they are.
 */
export type ExtraEntry = { id: string; level: number; size: number; difficulty: number; fun: number; hash: string };

export function decodeExtra(code: string, position: number): ExtraEntry {
  const [size, difficulty, fun, hash] = code.split(".");
  const level = EXTRA_FROM + position;
  const id = `normal-${level}`;
  return { id, level, size: Number(size), difficulty: Number(difficulty), fun: Number(fun), hash: hash || id };
}

export function encodeExtra(entry: Omit<ExtraEntry, "id" | "level">, id: string): string {
  const base = `${entry.size}.${entry.difficulty}.${entry.fun}`;
  return entry.hash === id ? base : `${base}.${entry.hash}`;
}

export const EXTRA_ENTRIES: readonly ExtraEntry[] = (extraData as string[]).map(decodeExtra);

const BY_ID = new Map(EXTRA_ENTRIES.map((entry) => [entry.id, entry]));

export function extraEntry(id: string): ExtraEntry | undefined {
  return BY_ID.get(id);
}
