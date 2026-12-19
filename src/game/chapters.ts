import type { KeyTechnique } from "./human-score.ts";

/**
 * The game is one ladder of levels. Chapters cut it by the technique a puzzle is built
 * around, in the order a player learns them.
 */
/**
 * "extra" (番外) comes after 上級: boards with the feel of the start of 中級, added 2026-12-17
 * (scripts/gen/build-extra.ts). It goes last so no level a player has open or cleared moves.
 */
export const CHAPTERS = ["intro", "attack", "pair", "group", "extra"] as const;
export type Chapter = (typeof CHAPTERS)[number];

/**
 * The 番外 boards are normal-201 and up (scripts/gen/build-extra.ts), put after 上級 so every
 * level a save has open or cleared keeps its step. The ids start at 201 because no catalog
 * (catalog-v3 went to normal-161) ever used them, so no old save holds a clear or a board
 * under them. Pack conversions of old saves (storage.ts) leave them out.
 */
export const EXTRA_FROM = 201;

/**
 * 番外 boards from here on (レベル1001〜) are in a second chunk, puzzles-extra-2.json, so a player
 * in either half loads about 850–1000 boards, not all of them.
 */
export const EXTRA2_FROM = 1056;

/** The boards made for the rounds of レベル1001〜2000 (loops.ts) are a third chunk, puzzles-extra-3.json. */
export const EXTRA3_FROM = 2056;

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
  extra: "番外",
};

/** Fits a fifth of a phone-width tab bar. */
export const CHAPTER_SHORT: Record<Chapter, string> = CHAPTER_LABEL;

export const CHAPTER_NOTE: Record<Chapter, string> = {
  intro: "ルールに慣れる",
  attack: "8×8から。ひと工夫いる盤",
  pair: "じっくり考える盤",
  group: "いちばん手ごわい盤",
  extra: "中級の手ごたえを、もっと。1001からは20問の巡",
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
