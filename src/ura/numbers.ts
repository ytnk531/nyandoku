import { cageLabel, cages, colsOf, cross, digitMark, flags, frame, type Game, grid, lowDigitMark, maskOf, mid, model, near4, near8, type Puzzle, range, regionsOf, rooms, rowsOf, sides, startWith, text, U, walls } from "./base.ts";
import { type Con, tag } from "./engine.ts";
import { different, differentSum, follows, pair, sequence } from "./rules.ts";

const answer = (p: Puzzle) => [...p.s].map((char) => parseInt(char, 36));
const digits = (n: number) => maskOf(range(1, n));
const latin = (p: Puzzle): Con[] => [
  ...rowsOf(p.w, p.h).map((cells) => different(cells, `横1行には、1〜${p.w}が1つずつ入ります。`, digits(p.w))),
  ...colsOf(p.w, p.h).map((cells) => different(cells, `縦1列には、1〜${p.w}が1つずつ入ります。`, digits(p.w))),
];
/** Ordinary boxes: 3×3 on a 9×9 board, 3 wide and 2 tall on a 6×6 one. */
export function boxes(n: number): string {
  const tall = n === 9 ? 3 : 2;
  return rowsOf(n, n).flat().map((cell) => Math.floor(Math.floor(cell / n) / tall) * tall + Math.floor((cell % n) / 3)).join("");
}
const upTo = (p: Puzzle) => range(1, p.w);
const base = { group: "number", kind: "pad", label: String, mark: digitMark } as const;
const small = (x: number, y: number, value: string | number, size = 8) => text(x, y, value, "i-text", size);

/** Runs of white cells on a crossword-like board, each with the black cell that carries its sum. */
export function runs(p: Puzzle): { cells: number[]; head: number; down: boolean }[] {
  const out: { cells: number[]; head: number; down: boolean }[] = [];
  for (const [lines, down] of [[rowsOf(p.w, p.h), false], [colsOf(p.w, p.h), true]] as const) {
    for (const line of lines) {
      let head = line[0]!;
      let cells: number[] = [];
      for (const cell of [...line.slice(1), -1]) {
        if (cell >= 0 && p.b![cell] === ".") {
          cells.push(cell);
          continue;
        }
        if (cells.length > 0) out.push({ cells, head, down });
        head = cell;
        cells = [];
      }
    }
  }
  return out;
}

/** The clue lines around a board: which cells each looks along, and where it is written. */
export function views(p: Puzzle): { cells: number[]; x: number; y: number; side: string }[] {
  const { w, h } = p;
  const out = 0.42 * U;
  return [
    ...colsOf(w, h).map((cells, x) => ({ cells, x: x * U + U / 2, y: -out, side: "上" })),
    ...colsOf(w, h).map((cells, x) => ({ cells: cells.toReversed(), x: x * U + U / 2, y: h * U + out, side: "下" })),
    ...rowsOf(w, h).map((cells, y) => ({ cells, x: -out, y: y * U + U / 2, side: "左" })),
    ...rowsOf(w, h).map((cells, y) => ({ cells: cells.toReversed(), x: w * U + out, y: y * U + U / 2, side: "右" })),
  ];
}
export function seen(heights: number[]): number {
  let top = 0;
  let count = 0;
  for (const height of heights) {
    if (height <= top) continue;
    top = height;
    count += 1;
  }
  return count;
}

/** "3+" and the like, worked out from the answer. */
export function cageGoal(op: string, values: number[]): number {
  if (op === "+") return values.reduce((a, b) => a + b, 0);
  if (op === "×") return values.reduce((a, b) => a * b, 1);
  const [low, high] = [Math.min(...values), Math.max(...values)];
  return op === "−" ? high - low : high / low;
}
const OPS: Record<string, string> = { a: "+", m: "×", s: "−", d: "÷", n: "" };

/** ● one is double the other, ○ they differ by one. Between 1 and 2 the board shows ●. */
export const dotBetween = (a: number, b: number) => (a === b * 2 || b === a * 2 ? "●" : Math.abs(a - b) === 1 ? "○" : "");
export const LETTER_COUNT = 3;

/** Numbers one apart that are both on the board: their cells, and whether they touch. */
function steps(p: Puzzle, state: readonly number[]): [number, number, boolean][] {
  const adj = near4(p.w, p.h);
  const at = new Map(state.map((value, cell) => [value, cell]));
  return range(1, p.w * p.h - 1).flatMap((k): [number, number, boolean][] => {
    const [a, b] = [at.get(k), at.get(k + 1)];
    return a === undefined || b === undefined ? [] : [[a, b, adj[a]!.includes(b)]];
  });
}

export const NUMBER_GAMES: Game[] = [
  {
    ...base,
    id: "nanpure",
    name: "ナンプレ",
    lead: "横・縦・太枠のどれにも、同じ数字が入らないようにうめます。",
    icon: `<path d="M3 3h18v18H3zM9 3v18M15 3v18M3 9h18M3 15h18"/>${small(6, 6, 5)}${small(12, 12, 3)}${small(18, 18, 7)}`,
    values: upTo,
    model: (p) => model(startWith(p, digits(p.w)), [...latin(p), ...regionsOf(boxes(p.w)).map((cells) => different(cells, `太枠の中には、1〜${p.w}が1つずつ入ります。`, digits(p.w)))]),
    under: (p) => grid(p.w, p.h) + walls(p.w, p.h, boxes(p.w)),
  },
  {
    ...base,
    id: "ibitsu",
    name: "変形ナンプレ",
    lead: "横・縦・色分けのどれにも、同じ数字が入らないようにうめます。",
    icon: `<path d="M3 3h18v18H3zM3 9h6v6h6V3M9 15v6M15 15h6"/>${small(6, 6, 2)}${small(12, 18, 4)}`,
    values: upTo,
    model: (p) => model(startWith(p, digits(p.w)), [...latin(p), ...regionsOf(p.r!).map((cells) => different(cells, `同じ色のマスには、1〜${p.w}が1つずつ入ります。`, digits(p.w)))]),
    under: (p) => rooms(p.w, p.h, p.r!),
  },
  {
    ...base,
    mark: lowDigitMark,
    id: "wakutashi",
    name: "足し算ナンプレ",
    lead: "点線の中を足すと左上の数になるように、ナンプレをうめます。",
    icon: `<path stroke-dasharray="2 1.6" d="M4 4h16v7h-8v9H4z"/>${small(9, 9, 15, 7)}`,
    values: upTo,
    model: (p) => {
      const s = answer(p);
      const cageCons = regionsOf(p.r!).map((cells, index) => tag(differentSum(cells, "点線の中を足すと、左上の数になります。", cells.reduce((sum, cell) => sum + s[cell]!, 0)), { clue: `g${index}` }));
      return model(startWith(p, digits(p.w)), [...latin(p), ...regionsOf(boxes(p.w)).map((cells) => different(cells, `太枠の中には、1〜${p.w}が1つずつ入ります。`, digits(p.w))), ...cageCons]);
    },
    under: (p) => grid(p.w, p.h) + walls(p.w, p.h, boxes(p.w)) + cages(p.w, p.h, p.r!),
    over: (p, _, tone) => {
      const s = answer(p);
      return regionsOf(p.r!).map((cells, index) => cageLabel(cells[0]!, p.w, cells.reduce((sum, cell) => sum + s[cell]!, 0), tone(`g${index}`))).join("");
    },
  },
  {
    ...base,
    id: "futougou",
    name: "不等号パズル",
    lead: "「＜」の向きに合うように、横と縦に違う数字を入れます。",
    icon: `<path d="M3 7h7v10H3zM14 7h7v10h-7z"/><path d="M13.2 10l-2.4 2 2.4 2"/>${small(6.5, 12, 1)}${small(17.5, 12, 4)}`,
    values: upTo,
    model: (p) => {
      const s = answer(p);
      const shown = flags(p.c, p.c!.length);
      return model(startWith(p, digits(p.w)), [
        ...latin(p),
        ...sides(p.w, p.h).filter((_, index) => shown[index]).map(([a, b]) => pair(a, b, "不等号は、開いているほうが大きい数字です。", s[a]! < s[b]! ? (x, y) => x < y : (x, y) => x > y)),
      ]);
    },
    under: (p) => {
      const s = answer(p);
      const tiles = p.s.replace(/./g, (_, cell: number) => `<rect class="tile" x="${(cell % p.w) * U + 5}" y="${Math.floor(cell / p.w) * U + 5}" width="${U - 10}" height="${U - 10}" rx="4"/>`);
      const signs = sides(p.w, p.h).map(([a, b], index) => {
        if (p.c![index] !== "1") return "";
        const [ax, ay] = mid(a, p.w);
        const [bx, by] = mid(b, p.w);
        const turn = (b === a + 1 ? 0 : 90) + (s[a]! > s[b]! ? 0 : 180);
        return `<path class="ineq" transform="translate(${(ax + bx) / 2} ${(ay + by) / 2}) rotate(${turn})" d="M-3 -5.5L3 0L-3 5.5"/>`;
      });
      return `<rect class="sheet" width="${p.w * U}" height="${p.h * U}"/>${tiles}${signs.join("")}${frame(p.w, p.h)}`;
    },
  },
  {
    ...base,
    id: "biru",
    name: "見えるビル",
    lead: "外の数字は、そこから見えるビルの数。ビルの高さを当てます。",
    icon: `<path class="i-fill" d="M4 21v-6h4v6zM10 21V9h4v12zM16 21V3h4v18z"/><path d="M2 21h20"/>`,
    values: upTo,
    margin: () => [0.8, 0.8, 0.8, 0.8],
    model: (p) => {
      const s = answer(p);
      const cons = views(p).flatMap(({ cells, side }, index) => {
        if (p.c![index] !== "1") return [];
        const goal = seen(cells.map((cell) => s[cell]!));
        const con = sequence(
            cells,
            `${side}から見ると、ビルが${goal}棟見えます。高いビルは、うしろの低いビルをかくします。`,
            0,
            (state, value) => {
              const used = state & 0xff;
              if (used & (1 << value)) return -1;
              const count = (state >> 8) + (used < 1 << value ? 1 : 0);
              return count > goal ? -1 : (used | (1 << value)) + (count << 8);
            },
            (state) => state >> 8 === goal,
          );
        return [tag(con, { clue: `v${index}` })];
      });
      return model(startWith(p, digits(p.w)), [...latin(p), ...cons]);
    },
    under: (p) => grid(p.w, p.h),
    over: (p, _, tone) => {
      const s = answer(p);
      return views(p).map(({ cells, x, y }, index) => (p.c![index] === "1" ? text(x, y, seen(cells.map((cell) => s[cell]!)), `clue ${tone(`v${index}`)}`, 18) : "")).join("");
    },
  },
  {
    ...base,
    mark: lowDigitMark,
    id: "keisan",
    name: "計算ブロック",
    lead: "太枠の中を計算すると左上の数になるように、数字を入れます。",
    icon: `<path d="M3 3h18v18H3zM12 3v18M3 12h18"/><path d="M5.5 7.5h4M7.5 5.5v4M14.5 7.5h4M5.8 14.8l3.4 3.4M9.2 14.8l-3.4 3.4M14.5 16.5h4M16.5 14.4v.1M16.5 18.5v.1"/>`,
    values: upTo,
    model: (p) => {
      const s = answer(p);
      const cons = regionsOf(p.r!).map((cells, index) => tag(cageCon(cells, index), { clue: `g${index}`, goal: true }));
      function cageCon(cells: number[], index: number): Con {
        const op = OPS[p.b![index]!]!;
        const goal = cageGoal(op || "+", cells.map((cell) => s[cell]!));
        const why = `太枠の中を「${op || "+"}」で計算すると、${goal}になります。`;
        if (op === "−") return pair(cells[0]!, cells[1]!, why, (x, y) => Math.abs(x - y) === goal);
        if (op === "÷") return pair(cells[0]!, cells[1]!, why, (x, y) => x === y * goal || y === x * goal);
        if (op === "×") return sequence(cells, why, 1, (all, value) => (goal % (all * value) ? -1 : all * value), (all) => all === goal);
        return sequence(cells, why, 0, (all, value) => (all + value > goal ? -1 : all + value), (all) => all === goal);
      }
      return model(startWith(p, digits(p.w)), [...latin(p), ...cons]);
    },
    under: (p) => grid(p.w, p.h) + walls(p.w, p.h, p.r!),
    over: (p, _, tone) => {
      const s = answer(p);
      const labels = regionsOf(p.r!).map((cells, index) => {
        const op = OPS[p.b![index]!]!;
        return cageLabel(cells[0]!, p.w, `${cageGoal(op || "+", cells.map((cell) => s[cell]!))}${op}`, tone(`g${index}`));
      });
      return labels.join("");
    },
  },
  {
    ...base,
    id: "maru",
    name: "白丸黒丸",
    lead: "白丸は差が1、黒丸は片方が2倍。丸をヒントに数字を入れます。",
    icon: `<path d="M3 7h18v10H3zM9 7v10M15 7v10"/><circle cx="9" cy="12" r="2.4" class="i-hole"/><circle cx="15" cy="12" r="2.4" class="i-fill"/>`,
    values: upTo,
    model: (p) => {
      const s = answer(p);
      return model(startWith(p, digits(p.w)), [
        ...latin(p),
        ...sides(p.w, p.h).map(([a, b]) => {
          const kind = dotBetween(s[a]!, s[b]!);
          return pair(a, b, kind === "●" ? "黒丸の両どなりは、片方がもう片方の2倍です。" : kind ? "白丸の両どなりは、差が1です。" : "丸がないので、差が1でも2倍でもありません。", (x, y) => dotBetween(x, y) === kind);
        }),
      ]);
    },
    under: (p) => {
      const s = answer(p);
      return (
        grid(p.w, p.h) +
        sides(p.w, p.h)
          .map(([a, b]) => {
            const kind = dotBetween(s[a]!, s[b]!);
            if (!kind) return "";
            const [ax, ay] = mid(a, p.w);
            const [bx, by] = mid(b, p.w);
            return `<circle class="${kind === "●" ? "bead full" : "bead"}" cx="${(ax + bx) / 2}" cy="${(ay + by) / 2}" r="5"/>`;
          })
          .join("")
      );
    },
  },
  {
    ...base,
    id: "tashizan",
    name: "足し算クロス",
    lead: "合計が黒いマスの数になるように、1〜9を入れます。",
    icon: `<path d="M3 3h18v18H3zM12 3v18M3 12h18"/><path class="i-fill" d="M3 3h9v9H3z"/><path class="i-hole" d="M3.8 3.8l7.4 7.4"/>${small(16.5, 7.5, 9)}${small(7.5, 16.5, 7)}`,
    values: () => range(1, 9),
    model: (p) => {
      const s = answer(p);
      return model(
        [...p.b!].map((char, cell) => (char === "#" ? 1 : p.g?.[cell] === "1" ? 1 << s[cell]! : digits(9))),
        runs(p).map(({ cells, down }, index) => {
          const sum = cells.reduce((all, cell) => all + s[cell]!, 0);
          return tag(differentSum(cells, `${down ? "縦" : "横"}に続く${cells.length}マスを足すと${sum}になります。同じ数字は使えません。`, sum), { clue: `s${index}` });
        }),
      );
    },
    under: (p) => {
      return grid(p.w, p.h) + [...p.b!].map((char, cell) => {
        if (char !== "#") return "";
        const x = (cell % p.w) * U;
        const y = Math.floor(cell / p.w) * U;
        return `<rect class="block" x="${x}" y="${y}" width="${U}" height="${U}"/><path class="slash" d="M${x} ${y}l${U} ${U}"/>`;
      }).join("");
    },
    over: (p, _, tone) => {
      const s = answer(p);
      const sums = runs(p).map(({ cells, head, down }, index) => {
        const x = (head % p.w) * U;
        const y = Math.floor(head / p.w) * U;
        return text(x + (down ? 12 : 28), y + (down ? 29 : 12), cells.reduce((sum, cell) => sum + s[cell]!, 0), `on-block ${tone(`s${index}`)}`, 13);
      });
      return sums.join("");
    },
  },
  {
    ...base,
    id: "otonari",
    name: "おとなり禁止",
    lead: "同じ数字がとなり合わないように、色ごとに1から順の数字を入れます。",
    icon: `<path d="M3 3h18v18H3zM3 9h6v6h6V3M9 15v6M15 15h6"/><path d="M10.5 10.5l3 3M13.5 10.5l-3 3"/>`,
    values: (p) => range(1, Math.max(...regionsOf(p.r!).map((cells) => cells.length))),
    model: (p) => {
      const areas = regionsOf(p.r!);
      const d = startWith(p, 0);
      for (const cells of areas) for (const cell of cells) d[cell]! ||= digits(cells.length);
      return model(d, [
        ...areas.map((cells) => different(cells, `同じ色のマスには、1〜${cells.length}が1つずつ入ります。`, digits(cells.length))),
        ...near8(p.w, p.h).flatMap((list, cell) => list.filter((to) => to > cell && p.r![to] !== p.r![cell]).map((to) => pair(cell, to, "同じ数字は、縦・横・ななめのとなりに置けません。", (x, y) => x !== y))),
      ]);
    },
    under: (p) => rooms(p.w, p.h, p.r!),
  },
  {
    ...base,
    id: "hibiku",
    name: "はなれ数字",
    lead: "同じ数字は、その数より近くに置けません。色ごとに1から順の数字を入れます。",
    icon: `<path d="M12 9v6M8.5 7.5a6 6 0 000 9M15.5 7.5a6 6 0 010 9M5.5 4.5a10 10 0 000 15M18.5 4.5a10 10 0 010 15"/>`,
    values: (p) => range(1, Math.max(...regionsOf(p.r!).map((cells) => cells.length))),
    model: (p) => {
      const areas = regionsOf(p.r!);
      const d = startWith(p, 0);
      for (const cells of areas) for (const cell of cells) d[cell]! ||= digits(cells.length);
      const most = Math.max(...areas.map((cells) => cells.length));
      const cons = [...rowsOf(p.w, p.h), ...colsOf(p.w, p.h)].flatMap((line) =>
        line.flatMap((cell, at) => line.slice(at + 1, at + 1 + most).map((to, gap) => pair(cell, to, "同じ数字どうしは、その数だけマスをあけて置きます。", (x, y) => x !== y || gap >= x))),
      );
      return model(d, [...areas.map((cells) => different(cells, `同じ色のマスには、1〜${cells.length}が1つずつ入ります。`, digits(cells.length))), ...cons]);
    },
    under: (p) => rooms(p.w, p.h, p.r!),
  },
  {
    ...base,
    kind: "pen",
    pens: [[1, "A"], [2, "B"], [3, "C"], [0, "×"]],
    id: "abc",
    name: "ABCならべ",
    lead: "横にも縦にも、A・B・Cを1つずつ入れます。",
    icon: `<path d="M8 3h13v13H8z"/><path d="M10.5 13l2.2-7 2.2 7M11.4 10.6h2.8M1.5 9.5h4M4 7.5l2 2-2 2"/>`,
    values: () => [1, 2, 3, 0],
    label: (value) => "×ABC"[value]!,
    margin: () => [0.8, 0.8, 0.8, 0.8],
    mark: (value, x, y) => (value === 0 ? cross(x, y) : text(x, y, "ABC"[value - 1]!, "ink", 23)),
    model: (p) => {
      const s = answer(p);
      const all = maskOf(range(1, LETTER_COUNT));
      const line = (cells: number[], why: string, first: number) =>
        sequence(
          cells,
          why,
          0,
          (used, value) => (value === 0 ? used : used & (1 << value) || (used === 0 && first > 0 && value !== first) ? -1 : used | (1 << value)),
          (used) => used === all,
        );
      return model(startWith(p, 15), [
        ...rowsOf(p.w, p.h).map((cells) => tag(line(cells, "横1行に、A・B・Cが1つずつ入ります。", 0), { sweep: true, goal: true })),
        ...colsOf(p.w, p.h).map((cells) => tag(line(cells, "縦1列に、A・B・Cが1つずつ入ります。", 0), { sweep: true, goal: true })),
        ...views(p).flatMap(({ cells, side }, index) => (p.c![index] === "1" ? [tag(line(cells, `${side}の文字は、そこから見て最初に出てくる文字です。`, cells.map((cell) => s[cell]!).find((value) => value > 0)!), { clue: `v${index}` })] : [])),
      ]);
    },
    under: (p) => grid(p.w, p.h),
    over: (p, _, tone) => {
      const s = answer(p);
      return views(p).map(({ cells, x, y }, index) => (p.c![index] === "1" ? text(x, y, "×ABC"[cells.map((cell) => s[cell]!).find((value) => value > 0)!]!, `clue ${tone(`v${index}`)}`, 18) : "")).join("");
    },
  },
  {
    ...base,
    kind: "path",
    id: "michi",
    name: "数字のひと筆書き",
    lead: "1から最後の数まで、となりのマスへ順番につないで全部うめます。",
    icon: `<path d="M5 19V5h7v14h7V5"/><circle cx="5" cy="19" r="2" class="i-fill"/><circle cx="19" cy="5" r="2" class="i-fill"/>`,
    values: (p) => range(1, p.w * p.h),
    mark: (value, x, y) => text(x, y, value, "ink", 19),
    model: (p) => {
      const all = p.w * p.h;
      const adj = near4(p.w, p.h);
      return model(startWith(p, digits(all)), [
        tag(different(range(0, all - 1), "どの数字も、1回ずつ使います。", digits(all)), { quiet: true }),
        ...range(1, all - 1).map((k) => tag(follows(k, adj, `${k}と${k + 1}は、縦か横でとなり合います。`), { quiet: true })),
      ]);
    },
    under: (p) => grid(p.w, p.h),
    // The road so far: a broad band under the numbers, so a gap is easy to see.
    scene: (p, state) => {
      let path = "";
      for (const [a, b, joined] of steps(p, state)) {
        if (!joined) continue;
        const [ax, ay] = mid(a, p.w);
        const [bx, by] = mid(b, p.w);
        path += `M${ax} ${ay}L${bx} ${by}`;
      }
      return `<path class="trail" d="${path}"/>`;
    },
    flaws: (p, state) => steps(p, state).flatMap(([a, b, joined]) => (joined ? [] : [a, b])),
  },
];
