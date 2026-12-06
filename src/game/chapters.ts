import type { KeyTechnique } from "./human-score.ts";

/**
 * The game is one ladder of levels. Chapters cut it by the technique a puzzle is built
 * around, in the order a player learns them.
 */
export const CHAPTERS = ["intro", "attack", "pair", "group"] as const;
export type Chapter = (typeof CHAPTERS)[number];

/** Full name, for home and the play screen. */
export const CHAPTER_LABEL: Record<Chapter, string> = {
  intro: "入門",
  attack: "色ふさぎ",
  pair: "2色の数え上げ",
  group: "3色以上の数え上げ",
};

/** Fits a quarter of a phone-width tab bar. */
export const CHAPTER_SHORT: Record<Chapter, string> = {
  intro: "入門",
  attack: "色ふさぎ",
  pair: "2色",
  group: "3色以上",
};

export const CHAPTER_NOTE: Record<Chapter, string> = {
  intro: "ルールに慣れる・1列そろい",
  attack: "置くと色をふさぐマス",
  pair: "2色が2行に収まったら",
  group: "N色がN行に収まったら",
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
