import type { KeyTechnique } from "./human-score.ts";

/**
 * The game is one ladder of levels. Chapters cut it by the technique a puzzle is built
 * around, in the order a player learns them.
 */
export const CHAPTERS = ["intro", "attack", "pair", "group"] as const;
export type Chapter = (typeof CHAPTERS)[number];

/**
 * What players see is how hard a chapter is, never the technique it is built around: a name
 * like 「数え上げ」 next to the level tells the player how to solve it (the player, 2026-12-07).
 * Technique names live only in hint answers and 手筋集.
 */
export const CHAPTER_LABEL: Record<Chapter, string> = {
  intro: "入門",
  attack: "初級",
  pair: "中級",
  group: "上級",
};

/** Fits a quarter of a phone-width tab bar. */
export const CHAPTER_SHORT: Record<Chapter, string> = CHAPTER_LABEL;

export const CHAPTER_NOTE: Record<Chapter, string> = {
  intro: "ルールに慣れる",
  attack: "8×8から。ひと工夫いる盤",
  pair: "じっくり考える盤",
  group: "いちばん手ごわい盤",
};

export function chapterNumber(chapter: Chapter): number {
  return CHAPTERS.indexOf(chapter) + 1;
}

export function isChapter(value: string | undefined): value is Chapter {
  return (CHAPTERS as readonly string[]).includes(value ?? "");
}

export function chapterForKey(key: KeyTechnique): Chapter {
  if (key === "single" || key === "lock") return "intro";
  if (key === "attack") return "attack";
  if (key === "count-2") return "pair";
  if (key === "count-n") return "group";
  throw new Error(`no chapter for technique ${key}`);
}
