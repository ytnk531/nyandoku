import { paintFor } from "./palette.ts";
import type { CellUser, Puzzle } from "./types.ts";

export type Issue =
  | { type: "row-empty"; row: number }
  | { type: "row-multi"; row: number; count: number }
  | { type: "col-empty"; col: number }
  | { type: "col-multi"; col: number; count: number }
  | { type: "region-empty"; region: number }
  | { type: "region-multi"; region: number; count: number }
  | { type: "adjacent"; a: number; b: number };

export type BoardReport = {
  solved: boolean;
  issues: Issue[];
  conflictCells: number[];
  catCount: number;
};

export function cellIndex(size: number, row: number, col: number): number {
  return row * size + col;
}

export function solutionIndexes(puzzle: Puzzle): number[] {
  return puzzle.solution.map((col, row) => cellIndex(puzzle.size, row, col));
}

export function placedCats(puzzle: Puzzle, user: readonly CellUser[]): number[] {
  const cats = new Set(puzzle.givens);
  for (let index = 0; index < user.length; index += 1) {
    if (user[index] === "cat") cats.add(index);
  }
  return [...cats];
}

export function evaluateBoard(puzzle: Puzzle, cats: readonly number[]): BoardReport {
  const size = puzzle.size;
  const unique = [...new Set(cats)];
  const byRow = Array.from({ length: size }, () => [] as number[]);
  const byCol = Array.from({ length: size }, () => [] as number[]);
  const byRegion = Array.from({ length: size }, () => [] as number[]);

  for (const index of unique) {
    const row = Math.floor(index / size);
    const col = index % size;
    byRow[row]!.push(index);
    byCol[col]!.push(index);
    byRegion[puzzle.regions[index]!]!.push(index);
  }

  const issues: Issue[] = [];
  const conflict = new Set<number>();

  for (let row = 0; row < size; row += 1) {
    const cells = byRow[row]!;
    if (cells.length === 0) issues.push({ type: "row-empty", row });
    if (cells.length > 1) {
      issues.push({ type: "row-multi", row, count: cells.length });
      cells.forEach((index) => conflict.add(index));
    }
  }
  for (let col = 0; col < size; col += 1) {
    const cells = byCol[col]!;
    if (cells.length === 0) issues.push({ type: "col-empty", col });
    if (cells.length > 1) {
      issues.push({ type: "col-multi", col, count: cells.length });
      cells.forEach((index) => conflict.add(index));
    }
  }
  for (let region = 0; region < size; region += 1) {
    const cells = byRegion[region]!;
    if (cells.length === 0) issues.push({ type: "region-empty", region });
    if (cells.length > 1) {
      issues.push({ type: "region-multi", region, count: cells.length });
      cells.forEach((index) => conflict.add(index));
    }
  }

  for (let i = 0; i < unique.length; i += 1) {
    for (let j = i + 1; j < unique.length; j += 1) {
      const a = unique[i]!;
      const b = unique[j]!;
      const ar = Math.floor(a / size);
      const ac = a % size;
      const br = Math.floor(b / size);
      const bc = b % size;
      if (Math.max(Math.abs(ar - br), Math.abs(ac - bc)) <= 1) {
        issues.push({ type: "adjacent", a, b });
        conflict.add(a);
        conflict.add(b);
      }
    }
  }

  const solved = unique.length === size && issues.length === 0;
  return {
    solved,
    issues,
    conflictCells: [...conflict],
    catCount: unique.length,
  };
}

export function shadedCells(puzzle: Puzzle, cats: readonly number[]): Set<number> {
  const size = puzzle.size;
  const catSet = new Set(cats);
  const shade = new Set<number>();
  for (const index of cats) {
    const row = Math.floor(index / size);
    const col = index % size;
    const region = puzzle.regions[index];
    for (let c = 0; c < size; c += 1) {
      const cell = cellIndex(size, row, c);
      if (!catSet.has(cell)) shade.add(cell);
    }
    for (let r = 0; r < size; r += 1) {
      const cell = cellIndex(size, r, col);
      if (!catSet.has(cell)) shade.add(cell);
    }
    for (let cell = 0; cell < puzzle.regions.length; cell += 1) {
      if (puzzle.regions[cell] === region && !catSet.has(cell)) shade.add(cell);
    }
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        const rr = row + dr;
        const cc = col + dc;
        if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
        const cell = cellIndex(size, rr, cc);
        if (!catSet.has(cell)) shade.add(cell);
      }
    }
  }
  return shade;
}

/** One line for the status bar. Null when no placed cat breaks a rule. */
export function conflictStatus(report: BoardReport): string | null {
  const column = widest(report, "col-multi");
  if (column) return `同じ列に${column}匹います`;
  const row = widest(report, "row-multi");
  if (row) return `同じ行に${row}匹います`;
  const region = widest(report, "region-multi");
  if (region) return `同じ色に${region}匹います`;
  if (report.issues.some((issue) => issue.type === "adjacent")) return "隣り合っています";
  return null;
}

function widest(report: BoardReport, type: "col-multi" | "row-multi" | "region-multi"): number | null {
  let count = 0;
  for (const issue of report.issues) {
    if (issue.type === type) count = Math.max(count, issue.count);
  }
  return count > 1 ? count : null;
}

export function describeReport(puzzle: Puzzle, report: BoardReport): string[] {
  if (report.solved) return ["すべての条件がそろいました。"];

  const lines: string[] = [];
  const full = report.catCount >= puzzle.size;
  for (const issue of report.issues) {
    if (!full && (issue.type === "row-empty" || issue.type === "col-empty" || issue.type === "region-empty")) {
      continue;
    }
    if (issue.type === "adjacent") continue;
    lines.push(issueLine(puzzle, issue));
  }
  const touches = report.issues.filter((issue) => issue.type === "adjacent").length;
  if (touches === 1) lines.push("ねこ同士が辺か角でふれています。");
  if (touches > 1) lines.push(`ねこ同士の接触が ${touches} か所あります。`);
  if (report.catCount < puzzle.size && lines.length === 0) {
    lines.push(`ねこは ${report.catCount}/${puzzle.size} 匹です。いまのところ、ぶつかりはありません。`);
  } else if (report.catCount < puzzle.size) {
    lines.unshift(`ねこは ${report.catCount}/${puzzle.size} 匹です。`);
  }
  return lines.slice(0, 6);
}

function issueLine(puzzle: Puzzle, issue: Issue): string {
  const regionName = (region: number) => paintFor(puzzle)[region]?.name ?? "この";
  switch (issue.type) {
    case "row-empty":
      return `${issue.row + 1}行目にねこがいません。`;
    case "row-multi":
      return `${issue.row + 1}行目にねこが${issue.count}匹います。`;
    case "col-empty":
      return `${issue.col + 1}列目にねこがいません。`;
    case "col-multi":
      return `${issue.col + 1}列目にねこが${issue.count}匹います。`;
    case "region-empty":
      return `${regionName(issue.region)}のエリアにねこがいません。`;
    case "region-multi":
      return `${regionName(issue.region)}のエリアにねこが${issue.count}匹います。`;
    case "adjacent":
      return "ねこ同士がふれています。";
  }
}

export function defaultCoach(puzzle: Puzzle): string {
  if (puzzle.givens.length > 0) {
    return "眠っているねこから、置けないマスを消しましょう。";
  }
  return "小さいエリアの候補から数えてみましょう。";
}

export function formatTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const ss = String(seconds).padStart(2, "0");
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, "0")}:${ss}`;
  return `${minutes}:${ss}`;
}
