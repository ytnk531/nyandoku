import type { Difficulty, Puzzle } from "../../src/game/types.ts";

export type GenRequest = {
  difficulty: Difficulty;
  size: number;
  givens: number;
  minRegion: number;
  seed: number;
};

export type Generator = {
  id: string;
  /** One sentence, shown in the tournament write-up. */
  idea: string;
  generate(request: GenRequest): Puzzle | null;
};
