import { HUMAN_LABEL, humanMovesAt, type HumanMove, type HumanTechnique, type MoveWhy } from "./human.ts";
import { paintFor, regionLetter } from "./palette.ts";
import type { CellUser, Puzzle } from "./types.ts";

/**
 * Hints in two steps, in the order a person thinks.
 *
 * Step 1 (`look`) lights the colors and lines to look at and asks a question,
 * so the player can still find the move. Step 2 (`show`) also marks the cells
 * and says why. Mistakes on the board come first: a wrong cat or a × on a
 * cell that holds a cat blocks every later step.
 */
export type HintKind = "wrong-cat" | "wrong-mark" | "move" | "reveal";

export type Hint = {
  kind: HintKind;
  technique: HumanTechnique | null;
  /** Cells the move changes: one cat, or the cells that become ×. */
  targets: number[];
  /** What the targets become. */
  becomes: "cat" | "mark" | "empty";
  /** Cells of the colors and lines behind the move, targets included. Lit in step 2. */
  focus: number[];
  /** Cells of the colors or lines the reasoning starts from. Lit in step 1. */
  lookFocus: number[];
  /** Step 1: where to look, without the answer. */
  look: string;
  /** Step 2: the answer and the reason. */
  show: string;
};

/** `letters`: the player shows each color's letter on the board, so name it with the color. */
export function buildHint(puzzle: Puzzle, user: readonly CellUser[], { letters = false, near = null }: { letters?: boolean; near?: number | null } = {}): Hint | null {
  const size = puzzle.size;
  const solution = new Set(puzzle.solution.map((col, row) => row * size + col));
  const given = new Set(puzzle.givens);
  const coord = (index: number) => `${Math.floor(index / size) + 1}行${(index % size) + 1}列`;

  const wrongCat = user.findIndex((cell, index) => cell === "cat" && !given.has(index) && !solution.has(index));
  if (wrongCat >= 0) {
    return {
      kind: "wrong-cat",
      technique: null,
      targets: [wrongCat],
      becomes: "empty",
      focus: [wrongCat],
      lookFocus: [wrongCat],
      look: `${coord(wrongCat)}のねこを見直してみましょう。`,
      show: `${coord(wrongCat)}のねこは、ほかの行・列・色の居場所をふさいでいます。外してみましょう。`,
    };
  }
  const wrongMark = user.findIndex((cell, index) => cell === "mark" && solution.has(index));
  if (wrongMark >= 0) {
    return {
      kind: "wrong-mark",
      technique: null,
      targets: [wrongMark],
      becomes: "empty",
      focus: [wrongMark],
      lookFocus: [wrongMark],
      look: `${coord(wrongMark)}の×を見直してみましょう。`,
      show: `${coord(wrongMark)}の×は早すぎました。ここはまだ消せません。×を外しましょう。`,
    };
  }

  const cats = [...given];
  const marks: number[] = [];
  user.forEach((cell, index) => {
    if (cell === "cat" && !given.has(index)) cats.push(index);
    if (cell === "mark") marks.push(index);
  });
  if (cats.length >= size) return null;

  const move = pickMove(humanMovesAt(puzzle, cats, marks), size, near);
  if (!move) {
    const next = puzzle.solution.map((col, row) => row * size + col).find((index) => !cats.includes(index));
    if (next === undefined) return null;
    return {
      kind: "reveal",
      technique: null,
      targets: [next],
      becomes: "cat",
      focus: [next],
      lookFocus: [next],
      look: `${coord(next)}のまわりを見てみましょう。`,
      show: `${coord(next)}にねこが入ります。`,
    };
  }
  const words = describe(puzzle, move, letters);
  const targets = move.cats.length > 0 ? move.cats : move.marks;
  return {
    kind: "move",
    technique: move.technique,
    targets,
    becomes: move.cats.length > 0 ? "cat" : "mark",
    focus: [...new Set([...focusCells(puzzle, move.why), ...targets])],
    lookFocus: move.why ? focusCells(puzzle, subjectOnly(move.why)) : targets,
    look: words.look,
    show: `${words.show}${named(move.technique)}`,
  };
}

/** The technique's name after the reason, so a hint teaches the same words as 手筋集 and ひらめき. */
function named(technique: HumanTechnique): string {
  if (technique === "memo" || technique === "single") return "";
  return `（${HUMAN_LABEL[technique]}）`;
}

/** Prefer the move that changes the most cells within the cheapest technique. */
/**
 * Of the cheapest moves on the board: one that places a cat first, then the one nearest the cell
 * the player last touched (`near`), so the hint lands where they were looking rather than wherever
 * the solver's scan met a move first; then the one with more ×.
 */
function pickMove(moves: HumanMove[], size: number, near: number | null): HumanMove | null {
  if (moves.length === 0) return null;
  const distance = (move: HumanMove) => {
    if (near === null) return 0;
    const cells = move.cats.length > 0 ? move.cats : move.marks;
    let best = Infinity;
    for (const cell of cells) best = Math.min(best, Math.max(Math.abs(Math.floor(cell / size) - Math.floor(near / size)), Math.abs((cell % size) - (near % size))));
    return best;
  };
  let best = moves[0]!;
  let bestDistance = distance(best);
  for (const move of moves) {
    const d = distance(move);
    const better =
      move.cats.length !== best.cats.length ? move.cats.length > best.cats.length : d !== bestDistance ? d < bestDistance : move.marks.length > best.marks.length;
    if (better) {
      best = move;
      bestDistance = d;
    }
  }
  return best;
}

function subjectOnly(why: MoveWhy): MoveWhy {
  return why.subject === "region" ? { ...why, lines: [] } : { ...why, regions: [] };
}

function focusCells(puzzle: Puzzle, why: MoveWhy | undefined): number[] {
  if (!why) return [];
  const size = puzzle.size;
  const regions = new Set(why.regions);
  const lines = new Set(why.lines);
  const out: number[] = [];
  puzzle.regions.forEach((region, index) => {
    const line = why.axis === "row" ? Math.floor(index / size) : index % size;
    if (regions.has(region) || lines.has(line)) out.push(index);
  });
  return out;
}

function describe(puzzle: Puzzle, move: HumanMove, letters: boolean): { look: string; show: string } {
  const size = puzzle.size;
  const paints = paintFor(puzzle);
  const why = move.why;
  const color = (id: number) => {
    const paint = paints[id];
    if (!paint) return "この色";
    const letter = letters ? regionLetter(paint.color) : "";
    return letter ? `${paint.name}（${letter}）` : paint.name;
  };
  const colors = (ids: number[]) => joinJa(ids.map(color));
  const lineWord = (axis: "row" | "col") => (axis === "row" ? "行" : "列");
  const lines = (ids: number[], axis: "row" | "col") => `${ids.map((id) => id + 1).join("・")}${lineWord(axis)}目`;
  const target = move.cats[0] ?? move.marks[0] ?? 0;
  const coord = `${Math.floor(target / size) + 1}行${(target % size) + 1}列`;
  const groupName = (w: MoveWhy) => (w.subject === "region" ? `${color(w.regions[0]!)}のエリア` : lines(w.lines, w.axis));

  switch (move.technique) {
    case "single":
      if (!why) break;
      return {
        look: `${groupName(why)}に、ねこを置ける場所はいくつ残っていますか？`,
        show: `${groupName(why)}でねこを置けるのは${coord}だけです。ここにねこを置きましょう。`,
      };
    case "lock":
      if (!why) break;
      if (why.subject === "region") {
        return {
          look: `${color(why.regions[0]!)}のエリアの、まだ置けるマスを見てみましょう。どの${lineWord(why.axis)}にありますか？`,
          show: `${color(why.regions[0]!)}のねこは${lines(why.lines, why.axis)}のどこかに入ります。だから${lines(why.lines, why.axis)}のほかの色のマスは×です。`,
        };
      }
      return {
        look: `${lines(why.lines, why.axis)}の、まだ置けるマスを見てみましょう。何色が残っていますか？`,
        show: `${lines(why.lines, why.axis)}のねこは${color(why.regions[0]!)}に入ります。だから${color(why.regions[0]!)}のほかの${lineWord(why.axis)}のマスは×です。`,
      };
    case "attack":
      if (!why) break;
      return {
        look: `${groupName(why)}のまわりで、ねこを置くと困るマスはありませんか？`,
        show: `${coord}にねこを置くと、${groupName(why)}の置き場がすべてふさがります。だから${coord}は×です。`,
      };
    case "count-2":
    case "count-n": {
      if (!why) break;
      const n = why.subject === "region" ? why.regions.length : why.lines.length;
      if (why.subject === "region") {
        return {
          look: `${colors(why.regions)}の${n}色に注目しましょう。この${n}色のねこは、どの${lineWord(why.axis)}に入りますか？`,
          show: `${colors(why.regions)}の${n}匹は、${lines(why.lines, why.axis)}の${n}${lineWord(why.axis)}に収まります。この${n}${lineWord(why.axis)}はこの${n}色で埋まるので、ほかの色のマスは×です。`,
        };
      }
      return {
        look: `${lines(why.lines, why.axis)}の${n}${lineWord(why.axis)}に注目しましょう。ねこが入れるのは何色ですか？`,
        show: `${lines(why.lines, why.axis)}の${n}匹は、${colors(why.regions)}の${n}色に入ります。この${n}色はこの${n}${lineWord(why.axis)}で埋まるので、ほかの${lineWord(why.axis)}のマスは×です。`,
      };
    }
    case "short-trial":
    case "long-trial":
    case "nested-trial":
      return {
        look: `${coord}にねこを置いたら、どうなるか考えてみましょう。`,
        show: `${coord}にねこを置くと、先でどこかの行・列・色の置き場がなくなります。だから${coord}は×です。`,
      };
    case "memo":
      break;
  }
  return { look: `${coord}を見てみましょう。`, show: `${coord}を確かめましょう。` };
}

function joinJa(items: string[]): string {
  if (items.length <= 2) return items.join("と");
  return `${items.slice(0, -1).join("・")}と${items[items.length - 1]}`;
}
