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
  /** 2 = one assumption, 3 = an assumption inside an assumption. Shallow steps omit this. */
  depth?: 2 | 3;
  /** Unknown cells facing the player when this step was chosen by search. */
  candidates?: number;
};

export const REGION_META = [
  { name: "あおみどり", color: "#67C5BF" },
  { name: "もも", color: "#DD84CB" },
  { name: "そら", color: "#6CB6DC" },
  { name: "きいろ", color: "#E8C94F" },
  { name: "ピンク", color: "#D896B3" },
  { name: "みどり", color: "#A9D893" },
  { name: "みかん", color: "#F0A36A" },
  { name: "ふじ", color: "#C9B6E8" },
] as const;

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  normal: "通常",
  hard: "ハード",
  ultra: "超難問",
};
