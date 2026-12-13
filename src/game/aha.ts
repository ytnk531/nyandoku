import { breakthroughAt, deductionsAt, HUMAN_LABEL, HUMAN_TIER, type HumanMove } from "./human.ts";
import type { CellUser, Puzzle } from "./types.ts";

export type Aha = { label: string };

/** A ひらめき on an ×: the cell that showed it, and every cell the same reasoning rules out. */
export type MarkAha = Aha & { cell: number; covers: number[] };

/**
 * The ひらめき comes where the thinking happened. On a board, that is usually an ×: the cell a
 * 色ふさぎ or a count rules out. The cat after it is then found by singles and is not one.
 *
 * Only facts count as the board the player had: right cats (and givens) and ×s that are really
 * off the answer. A wrong × or a wrong cat proves nothing.
 */
function known(puzzle: Puzzle, user: readonly CellUser[]): { cats: number[]; marks: number[] } {
  const isAnswer = (index: number) => puzzle.solution[Math.floor(index / puzzle.size)] === index % puzzle.size;
  const cats = new Set(puzzle.givens);
  const marks: number[] = [];
  user.forEach((value, index) => {
    if (value === "cat" && isAnswer(index)) cats.add(index);
    if (value === "mark" && !isAnswer(index)) marks.push(index);
  });
  return { cats: [...cats], marks };
}

/**
 * A ひらめき for a cat: the player put a right cat where, from the cats and right ×s already on
 * the board, singles and 1列そろい had run out, so they found a 色ふさぎ, a count, or something
 * harder in their head. When the ×s they wrote already led to this cat, the ひらめき was at
 * those ×s (markAhaFor) and the cat is just the follow-through. `user` is the board before it.
 */
export function ahaFor(puzzle: Puzzle, user: readonly CellUser[], cell: number): Aha | null {
  if (puzzle.solution[Math.floor(cell / puzzle.size)] !== cell % puzzle.size) return null;
  const { cats, marks } = known(puzzle, user);
  if (cats.includes(cell)) return null;
  const needed = breakthroughAt(puzzle, cats, marks);
  if (needed === null) return null;
  if (needed === "trial") return { label: "" };
  if (HUMAN_TIER[needed] < HUMAN_TIER.attack) return null;
  return { label: HUMAN_LABEL[needed] };
}

/**
 * A ひらめき for new ×s (one tap, or one stroke): one of them is off the answer, singles and
 * 1列そろい from the board before could not rule it out, a 色ふさぎ or a count could, and that
 * reasoning leaves the next cat easy (unlocksCat). A guess, even a lucky one, is not a deduction
 * any technique makes, so it is quiet. `seen` holds cells of a ひらめき already shown, so marking
 * the rest of the same reasoning stays quiet.
 */
export function markAhaFor(puzzle: Puzzle, user: readonly CellUser[], cells: readonly number[], seen: ReadonlySet<number> = new Set()): MarkAha | null {
  const isAnswer = (index: number) => puzzle.solution[Math.floor(index / puzzle.size)] === index % puzzle.size;
  const fresh = cells.filter((cell) => !isAnswer(cell) && user[cell] !== "mark" && user[cell] !== "cat" && !seen.has(cell));
  if (fresh.length === 0) return null;
  const { cats, marks } = known(puzzle, user);
  const { easy, hard } = deductionsAt(puzzle, cats, marks);
  for (const cell of fresh) {
    if (easy.has(cell)) continue;
    const move = cheapest(hard.filter((found) => found.marks.includes(cell)));
    if (!move) continue;
    const key = reasonKey(move);
    const covers = new Set<number>();
    for (const other of hard) if (reasonKey(other) === key) for (const ruled of other.marks) covers.add(ruled);
    if (!unlocksCat(puzzle, cats, [...marks, ...covers])) continue;
    return { cell, label: HUMAN_LABEL[move.technique], covers: [...covers] };
  }
  return null;
}

/**
 * True when, with this reasoning written down, the next cat is a single or a 1列そろい away: this
 * was the step that broke through, the one the player feels just before the cat. Steps on the way
 * to it stay quiet, so a stretch between cats has one ひらめき, as it did when cats showed it.
 */
function unlocksCat(puzzle: Puzzle, cats: readonly number[], marks: readonly number[]): boolean {
  const needed = breakthroughAt(puzzle, cats, marks);
  return needed === null || (needed !== "trial" && HUMAN_TIER[needed] < HUMAN_TIER.attack);
}

function cheapest(moves: HumanMove[]): HumanMove | undefined {
  return moves.reduce<HumanMove | undefined>((best, move) => (!best || HUMAN_TIER[move.technique] < HUMAN_TIER[best.technique] ? move : best), undefined);
}

/** Moves that start from the same colors and lines are one piece of reasoning (one 色ふさぎ can rule out several cells). */
function reasonKey(move: HumanMove): string {
  const why = move.why;
  return why ? `${move.technique}:${why.subject}:${why.axis}:${why.regions.join(",")}:${why.lines.join(",")}` : `${move.technique}:${move.marks.join(",")}`;
}
