import type { ReactNode } from "react";
import type { Difficulty } from "../game/types.ts";
import type { RatingValue } from "../storage.ts";

export type LevelChoice = { id: string; level: number };

export type LevelSamplerProps = {
  difficulty: Difficulty;
  levels: LevelChoice[];
  currentId: string;
  clearedIds: Set<string>;
  ratingOf?: (id: string) => RatingValue | null;
  onEditRating?: (id: string) => void;
  editing?: ReactNode;
  onPick: (puzzle: LevelChoice) => void;
};
