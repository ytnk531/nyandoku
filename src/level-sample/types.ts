import type { Difficulty } from "../game/types.ts";

export type LevelChoice = { id: string; level: number };

export type LevelSamplerProps = {
  difficulty: Difficulty;
  levels: LevelChoice[];
  currentId: string;
  clearedIds: Set<string>;
  onPick: (puzzle: LevelChoice) => void;
};
