export type Difficulty = "normal" | "hard" | "ultra";

export type Puzzle = {
  id: string;
  difficulty: Difficulty;
  level: number;
  size: number;
  /** Region id per cell, row-major. Ids are 0..size-1. */
  regions: number[];
  /** Cell indexes of cats that are already on the board and cannot be moved. */
  givens: number[];
  /** Column of the cat in each row. */
  solution: number[];
};

export type CellUser = "empty" | "mark" | "cat";

export type Technique =
  | "given"
  | "row-taken"
  | "col-taken"
  | "region-taken"
  | "neighbor"
  | "row-single"
  | "col-single"
  | "region-single"
  | "region-lock-row"
  | "region-lock-col"
  | "row-lock-region"
  | "col-lock-region"
  | "contradiction";

export type Step = {
  index: number;
  kind: "cat" | "mark";
  technique: Technique;
  reason: string;
};

export const REGION_META = [
  { name: "もも", color: "#F4B4C4" },
  { name: "はちみつ", color: "#F6D48A" },
  { name: "まっちゃ", color: "#9ED4B5" },
  { name: "みかん", color: "#F3B183" },
  { name: "そら", color: "#A9CEF0" },
  { name: "ふじ", color: "#D2C0F0" },
  { name: "ピーチ", color: "#F6C2A8" },
  { name: "たけ", color: "#C5E09A" },
] as const;

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  normal: "通常",
  hard: "ハード",
  ultra: "超難問",
};
