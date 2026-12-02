import type { Scores } from "./evaluate.ts";
import type { Puzzle } from "./types.ts";

/** A consecutive drop larger than this is a big reversal on the 0–100 scale. */
export const MAX_DIFFICULTY_DROP = 8;

/** How far difficulty may jump while the arranger is still picking the next puzzle. */
const MAX_DIFFICULTY_RISE = 8;

export type Scored = {
  puzzle: Puzzle;
  scores: Scores;
  key: string;
};

/**
 * Order one difficulty so substance band medians rise, without a big
 * difficulty reversal. Lower substance comes first when the difficulty
 * stays within a few points. That is what makes level 10, 20, 30… step up.
 */
export function arrangeLevels<T extends Scored>(items: readonly T[]): T[] {
  const left = [...items].sort(
    (a, b) => a.scores.substance - b.scores.substance || a.scores.difficulty - b.scores.difficulty || a.key.localeCompare(b.key),
  );
  const placed: T[] = [];
  while (left.length > 0) {
    const prev = placed[placed.length - 1];
    let pick = 0;
    if (prev) {
      const within = left.findIndex((item) => {
        const delta = item.scores.difficulty - prev.scores.difficulty;
        return delta >= -MAX_DIFFICULTY_DROP && delta <= MAX_DIFFICULTY_RISE;
      });
      if (within >= 0) pick = within;
      else {
        const noBigDrop = left.findIndex((item) => prev.scores.difficulty - item.scores.difficulty <= MAX_DIFFICULTY_DROP);
        if (noBigDrop >= 0) pick = noBigDrop;
      }
    }
    const [next] = left.splice(pick, 1);
    placed.push(next!);
  }
  return placed;
}

export function substanceBands(values: readonly number[]): number[] {
  const rest = values.slice(9);
  if (rest.length === 0) return [];
  const groups: number[][] = [];
  for (let index = 0; index < rest.length; index += 10) groups.push(rest.slice(index, index + 10));
  const tail = groups[groups.length - 1];
  if (groups.length >= 2 && tail && tail.length < 5) {
    groups[groups.length - 2]!.push(...groups.pop()!);
  }
  return groups.map((group) => {
    const sorted = [...group].sort((a, b) => a - b);
    return sorted[Math.floor((sorted.length - 1) / 2)]!;
  });
}

export function orderProblems(items: readonly Scored[]): string[] {
  const problems: string[] = [];
  for (let index = 1; index < items.length; index += 1) {
    const drop = items[index - 1]!.scores.difficulty - items[index]!.scores.difficulty;
    if (drop > MAX_DIFFICULTY_DROP) {
      problems.push(
        `${items[index]!.puzzle.id}: difficulty ${items[index - 1]!.scores.difficulty} → ${items[index]!.scores.difficulty}`,
      );
    }
  }
  const bands = substanceBands(items.map((item) => item.scores.substance));
  for (let index = 1; index < bands.length; index += 1) {
    if (bands[index]! < bands[index - 1]!) {
      problems.push(`substance band ${index + 1} median ${bands[index]} is below ${bands[index - 1]}`);
    }
  }
  if (bands.length >= 2 && bands[bands.length - 1]! <= bands[0]!) {
    problems.push(`substance does not rise (${bands[0]} → ${bands[bands.length - 1]})`);
  }
  return problems;
}
