import type { ReactNode } from "react";
import type { RatingValue } from "../storage.ts";

/** `level` is the ladder step players see. */
export type LevelChoice = { id: string; level: number; size: number };

export type LevelSamplerProps = {
  /** Heading, e.g. the chapter name. */
  title: string;
  levels: LevelChoice[];
  currentId: string;
  clearedIds: Set<string>;
  ratingOf?: (id: string) => RatingValue | null;
  onEditRating?: (id: string) => void;
  editing?: ReactNode;
  onPick: (puzzle: LevelChoice) => void;
};
