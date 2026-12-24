import { STORAGE_PREFIX } from "../env.ts";
import { readItem, writeItem } from "../local-store.ts";
import type { MineWay } from "./hands.ts";

/**
 * What the player did in ねこの裏口, in its own key: it never touches にゃんどく's save, points or
 * ranking, so nothing here is worth faking and nothing here can harm that save.
 */
export const URA_KEY = `${STORAGE_PREFIX}-ura-v1`;
/** Boards left half done. The oldest go first, so this key stays small beside the main save. */
const MAX_BOARDS = 60;

/** `t`: milliseconds spent, `m`: mines stepped on. */
type Board = { s: string; n?: string; at: number; t?: number; m?: number };
/** `seen`: games whose 遊び方 has opened by itself once. `mine`: how the player plays mines. */
export type Shelf = { done: Record<string, string>; boards: Record<string, Board>; seen: Record<string, 1>; mine: MineWay };
export type Play = { state: number[]; notes: number[]; spent: number; misses: number };

export function parseShelf(raw: string | null): Shelf {
  const shelf: Shelf = { done: {}, boards: {}, seen: {}, mine: "tap" };
  try {
    const data = JSON.parse(raw ?? "{}") as Partial<Shelf> | null;
    for (const [id, line] of Object.entries(data?.done ?? {})) if (typeof line === "string" && /^[01]*$/.test(line)) shelf.done[id] = line;
    for (const [id, board] of Object.entries(data?.boards ?? {})) if (typeof board?.s === "string" && typeof board.at === "number") shelf.boards[id] = board;
    for (const [id, once] of Object.entries(data?.seen ?? {})) if (once === 1) shelf.seen[id] = 1;
    if (data?.mine === "slide") shelf.mine = "slide";
  } catch {
    // Broken data: start over rather than fail to open.
  }
  return shelf;
}
export const readShelf = () => parseShelf(readItem(URA_KEY));

/** Reads the newest copy, changes it and writes it back at once, so two tabs keep each other's clears. */
function change(edit: (shelf: Shelf) => void) {
  const shelf = readShelf();
  edit(shelf);
  const old = Object.entries(shelf.boards).sort(([, a], [, b]) => b.at - a.at).slice(MAX_BOARDS);
  for (const [id] of old) delete shelf.boards[id];
  writeItem(URA_KEY, JSON.stringify(shelf));
}

export const isDone = (shelf: Shelf, game: string, at: number) => shelf.done[game]?.[at] === "1";
export const doneCount = (shelf: Shelf, game: string) => [...(shelf.done[game] ?? "")].filter((char) => char === "1").length;

export function markDone(game: string, at: number) {
  change((shelf) => {
    const line = (shelf.done[game] ?? "").padEnd(at + 1, "0");
    shelf.done[game] = `${line.slice(0, at)}1${line.slice(at + 1)}`;
    delete shelf.boards[`${game}-${at}`];
  });
}
export function markSeen(game: string) {
  change((shelf) => {
    shelf.seen[game] = 1;
  });
}
export function keepMineWay(way: MineWay) {
  change((shelf) => {
    shelf.mine = way;
  });
}
export function keepBoard(game: string, at: number, { state, notes, spent, misses }: Play) {
  change((shelf) => {
    const board: Board = { s: state.map((value) => (value < 0 ? "." : value.toString(36))).join(""), at: Date.now(), t: Math.round(spent) };
    if (misses) board.m = misses;
    if (notes.some(Boolean)) board.n = notes.map((mask) => (mask ? mask.toString(36) : "")).join(",");
    shelf.boards[`${game}-${at}`] = board;
  });
}
export function dropBoard(game: string, at: number) {
  change((shelf) => {
    delete shelf.boards[`${game}-${at}`];
  });
}
export function loadBoard(game: string, at: number, length: number): Play | null {
  const board = readShelf().boards[`${game}-${at}`];
  if (!board || board.s.length !== length) return null;
  const notes = (board.n ?? "").split(",").map((part) => parseInt(part, 36) || 0);
  return { state: [...board.s].map((char) => (char === "." ? -1 : parseInt(char, 36))), notes: Array.from({ length }, (_, cell) => notes[cell] ?? 0), spent: Number(board.t) || 0, misses: Number(board.m) || 0 };
}
