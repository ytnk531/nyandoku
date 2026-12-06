import { summarizeHuman, traceHuman, type HumanTechnique } from "./human.ts";
import type { Puzzle } from "./types.ts";

/** Techniques that get a short introduction the first time a puzzle needs them. */
export const INTRO_TECHNIQUES = ["lock", "attack", "count-2", "count-n"] as const satisfies readonly HumanTechnique[];
export type IntroTechnique = (typeof INTRO_TECHNIQUES)[number];

/** The techniques this puzzle needs that the player has not been shown, easiest first. */
export function newTechniques(puzzle: Puzzle, seen: readonly string[]): IntroTechnique[] {
  const counts = summarizeHuman(traceHuman(puzzle)).counts;
  return INTRO_TECHNIQUES.filter((technique) => (counts[technique] ?? 0) > 0 && !seen.includes(technique));
}

export function parseSeen(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}
