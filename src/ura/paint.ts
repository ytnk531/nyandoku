import { blocks2, colsOf, counts, dot, type Game, grid, mid, model, near4, paintMark, type Puzzle, regionsOf, rowsOf, sides, startWith, text, U, walls } from "./base.ts";
import type { Con } from "./engine.ts";
import { connected, count, EITHER, islands, NO, noRepeats, pair, sequence, twoIn } from "./rules.ts";

const answer = (p: Puzzle) => [...p.s].map((char) => parseInt(char, 36));
const total = (s: number[], cells: number[]) => cells.filter((cell) => s[cell] === 1).length;
const base = { group: "paint", kind: "cycle", values: () => [1, 0], label: (value: number) => (value ? "ぬる" : "ぬらない"), mark: paintMark } as const;
const notBoth = (a: number, b: number, why: string) => pair(a, b, why, (x, y) => !(x === 1 && y === 1));

export function blocksOf(line: number[]): number[] {
  return line.join("").split("0").filter(Boolean).map((run) => run.length);
}
/** A line of 0/1 whose runs of 1s have exactly these lengths. */
export function runsCon(cells: number[], blocks: number[], why: string): Con {
  return sequence(
    cells,
    why,
    0,
    (state, value) => {
      const at = state >> 5;
      const run = state & 31;
      if (value === 1) return at < blocks.length && run < blocks[at]! ? state + 1 : -1;
      if (run === 0) return state;
      return run === blocks[at] ? (at + 1) << 5 : -1;
    },
    (state) => ((state & 31) === 0 ? state >> 5 === blocks.length : state >> 5 === blocks.length - 1 && (state & 31) === blocks.at(-1)),
  );
}

/** Straight stretches that start in one room, cross a second and enter a third. */
export function threeRooms(p: Puzzle): number[][] {
  const out: number[][] = [];
  for (const line of [...rowsOf(p.w, p.h), ...colsOf(p.w, p.h)]) {
    const turns = line.map((_, at) => at).filter((at) => at > 0 && p.r![line[at]!] !== p.r![line[at - 1]!]);
    for (let index = 0; index + 1 < turns.length; index += 1) out.push(line.slice(turns[index]! - 1, turns[index + 1]! + 1));
  }
  return out;
}
/** Island sizes at their number cells; `c` is one base-36 digit per cell, 0 where there is none. */
export const islandClues = (p: Puzzle) => [...p.c!].map((char) => parseInt(char, 36));
const roomLabel = (cell: number, w: number, value: number, dark: boolean) =>
  `<text class="${dark ? "clue inverse" : "clue"}" x="${(cell % w) * U + 6}" y="${Math.floor(cell / w) * U + 16}" font-size="14">${value}</text>`;

export const PAINT_GAMES: Game[] = [
  {
    ...base,
    id: "oekaki",
    name: "お絵かきロジック",
    lead: "ぬり終わると、絵が出る",
    rules: ["盤の外の数は、その行や列で続けてぬるマスの長さです。並びは順番どおり。", "数と数のあいだは、1マス以上空きます。"],
    icon: `<path class="i-fill" d="M3 6h4v4H3zM17 6h4v4h-4zM7 10h10v4H7zM3 10h4v4H3zM17 10h4v4h-4zM7 14h10v4H7z"/>`,
    margin: (p) => [longest(colsOf(p.w, p.h), p) * 0.5 + 0.1, 0, 0, longest(rowsOf(p.w, p.h), p) * 0.36 + 0.2],
    model: (p) => {
      const s = answer(p);
      const lines = (list: number[][], why: string) => list.map((cells) => runsCon(cells, blocksOf(cells.map((cell) => s[cell]!)), why));
      return model(s.map(() => EITHER), [...lines(rowsOf(p.w, p.h), "この行の数"), ...lines(colsOf(p.w, p.h), "この列の数")]);
    },
    under: (p) => {
      const s = answer(p);
      const of = (cells: number[]) => {
        const list = blocksOf(cells.map((cell) => s[cell]!));
        return (list.length ? list : [0]).toReversed();
      };
      let fives = "";
      for (let x = 5; x < p.w; x += 5) fives += `M${x * U} 0V${p.h * U}`;
      for (let y = 5; y < p.h; y += 5) fives += `M0 ${y * U}H${p.w * U}`;
      return (
        `${grid(p.w, p.h)}<path class="medium" d="${fives}"/>` +
        colsOf(p.w, p.h).map((cells, x) => of(cells).map((value, at) => text(x * U + U / 2, -U * (0.3 + at * 0.5), value, "clue", 16)).join("")).join("") +
        rowsOf(p.w, p.h).map((cells, y) => of(cells).map((value, at) => text(-U * (0.26 + at * 0.36), y * U + U / 2, value, "clue", 16)).join("")).join("")
      );
    },
  },
  {
    ...base,
    id: "shirokuro",
    name: "しろくろ",
    lead: "3つ続いたら、だめ",
    rules: ["すべてのマスを白丸か黒丸にします。", "どの行、どの列も、白と黒は同じ数。", "同じ色は、たてにも横にも3つ続きません。"],
    icon: `<circle cx="7" cy="7" r="4" class="i-fill"/><circle cx="17" cy="7" r="4"/><circle cx="7" cy="17" r="4"/><circle cx="17" cy="17" r="4" class="i-fill"/>`,
    label: (value) => (value ? "黒" : "白"),
    model: (p) =>
      model(startWith(p, EITHER), [
        ...[...rowsOf(p.w, p.h).map((cells) => [cells, "この行"] as const), ...colsOf(p.w, p.h).map((cells) => [cells, "この列"] as const)].flatMap(([cells, name]) => [
          ...cells.slice(2).map((_, at) => count(cells.slice(at, at + 3), "3つ続かないこと", 1, 2)),
          count(cells, `${name}の白と黒の数`, cells.length / 2),
        ]),
      ]),
    under: (p) => grid(p.w, p.h),
    mark: (value, x, y) => `<circle class="${value ? "stone black" : "stone"}" cx="${x}" cy="${y}" r="13.5"/>`,
  },
  {
    ...base,
    id: "suisou",
    name: "水そう",
    lead: "水は下からたまる",
    rules: ["太枠は水そうです。水は下からたまり、同じ水そうの同じ高さは、すべて水か、すべて空です。", "盤の外の数は、その行や列で水が入るマスの数です。", "空のままの水そうがあってもかまいません。"],
    icon: `<path d="M3 4v16h18V4"/><path class="i-fill" d="M3 12q3-3 6 0t6 0 6 0v8H3z"/>`,
    label: (value) => (value ? "水" : "空"),
    margin: () => [0.8, 0, 0, 0.8],
    model: (p) => {
      const s = answer(p);
      const tanks = regionsOf(p.r!).flatMap((cells) => cells.slice(1).map((cell, at) => {
        const before = cells[at]!;
        const level = Math.floor(before / p.w) === Math.floor(cell / p.w);
        return pair(before, cell, "この水そうの水の高さ", level ? (x, y) => x === y : (x, y) => x <= y);
      }));
      return model(s.map(() => EITHER), [
        ...tanks,
        ...rowsOf(p.w, p.h).map((cells) => count(cells, "この行の数", total(s, cells))),
        ...colsOf(p.w, p.h).map((cells) => count(cells, "この列の数", total(s, cells))),
      ]);
    },
    under: (p) => grid(p.w, p.h) + walls(p.w, p.h, p.r!) + counts(p.w, p.h, (cell) => Number(p.s[cell])),
    mark: (value, x, y) => (value ? `<rect class="water" x="${x - U / 2 + 1.5}" y="${y - U / 2 + 1.5}" width="${U - 3}" height="${U - 3}"/>` : dot(x, y)),
  },
  {
    ...base,
    id: "futago",
    name: "ふたごぬり",
    lead: "ぬったマスは、2つでひと組",
    rules: ["どの太枠も、ちょうど2マスぬります。", "ぬったマスは、たてか横に必ず2マスでひと組。組どうしは、たてと横でとなり合いません（ななめはよい）。", "組は太枠をまたいでもかまいません。"],
    icon: `<path d="M3 3h18v18H3zM12 3v18"/><path class="i-fill" d="M8 6h8v4H8zM5 13h4v6H5z"/>`,
    model: (p) => {
      const adj = near4(p.w, p.h);
      return model([...p.s].map(() => EITHER), [
        ...regionsOf(p.r!).map((cells) =>
          twoIn(
            cells,
            "この太枠の2マス",
            // Side by side they are a pair already; apart, each needs a partner in another area.
            (a, b, d) => adj[a]!.includes(b) || [a, b].every((cell) => adj[cell]!.some((to) => p.r![to] !== p.r![cell] && d[to]! & 2)),
            (a, b) => (adj[a]!.includes(b) ? [...adj[a]!, ...adj[b]!] : []),
          ),
        ),
        ...adj.map((list, cell) =>
          sequence([cell, ...list], "2マスでひと組", 0, (state, value, at) => (at === 0 ? (value ? 1 : 9) : state === 9 ? 9 : value === 0 ? state : state === 1 ? 2 : -1), (state) => state === 9 || state === 2),
        ),
      ]);
    },
    under: (p) => grid(p.w, p.h) + walls(p.w, p.h, p.r!),
  },
  {
    ...base,
    id: "kaburi",
    name: "かぶり消し",
    lead: "だぶった数字をぬりつぶす",
    rules: ["同じ行や列に同じ数字が残らないように、余分なマスをぬりつぶします。", "ぬったマスどうしは、たてと横でとなり合いません。", "残った白いマスは、すべてたてと横でつながります。"],
    icon: `<path d="M3 7h18v10H3zM9 7v10M15 7v10"/><path class="i-fill" d="M9 7h6v10H9z"/>${text(6, 12.5, 4, "i-text", 8)}${text(18, 12.5, 4, "i-text", 8)}`,
    label: (value) => (value ? "消す" : "残す"),
    model: (p) => {
      const numbers = [...p.b!].map(Number);
      const line = (why: string) => (cells: number[]) => noRepeats(cells, cells.map((cell) => numbers[cell]!), why);
      return model([...p.s].map(() => EITHER), [
        ...rowsOf(p.w, p.h).map(line("この行の同じ数字")),
        ...colsOf(p.w, p.h).map(line("この列の同じ数字")),
        ...sides(p.w, p.h).map(([a, b]) => notBoth(a, b, "ぬったマスが離れること")),
        connected([...p.s].map((_, cell) => cell), near4(p.w, p.h), "白いマスがつながること", NO),
      ]);
    },
    under: (p) => grid(p.w, p.h),
    mark: (value, x, y) => (value ? paintMark(1, x, y) : `<circle class="keep" cx="${x}" cy="${y}" r="15"/>`),
    over: (p, state) => [...p.b!].map((char, cell) => text(...mid(cell, p.w), char, state[cell] === 1 ? "clue faded" : "clue", 20)).join(""),
  },
  {
    ...base,
    id: "heya",
    name: "部屋ぬり分け",
    lead: "白い廊下は2部屋まで",
    rules: ["部屋の数字は、その部屋でぬるマスの数です。数字のない部屋は、いくつぬってもかまいません。", "ぬったマスどうしは、たてと横でとなり合いません。残った白いマスは、すべてつながります。", "白いマスは、まっすぐ3つの部屋にまたがって続きません。"],
    icon: `<path d="M3 3h18v18H3zM3 11h11V3M14 11v10"/><path class="i-fill" d="M4 4h4v4H4zM16 14h4v4h-4zM8 12h4v4H8z"/>`,
    model: (p) => {
      const s = answer(p);
      return model(s.map(() => EITHER), [
        ...regionsOf(p.r!).flatMap((cells, index) => (p.c![index] === "1" ? [count(cells, "この部屋の数字", total(s, cells))] : [])),
        ...sides(p.w, p.h).map(([a, b]) => notBoth(a, b, "ぬったマスが離れること")),
        ...threeRooms(p).map((cells) => count(cells, "白が3部屋に続かないこと", 1, cells.length)),
        connected(s.map((_, cell) => cell), near4(p.w, p.h), "白いマスがつながること", NO),
      ]);
    },
    under: (p) => grid(p.w, p.h) + walls(p.w, p.h, p.r!),
    over: (p, state) => {
      const s = answer(p);
      return regionsOf(p.r!).map((cells, index) => (p.c![index] === "1" ? roomLabel(cells[0]!, p.w, total(s, cells), state[cells[0]!] === 1) : "")).join("");
    },
  },
  {
    ...base,
    id: "shima",
    name: "島と海",
    lead: "海はひとつにつながる",
    rules: ["数字は、そのマスをふくむ白い島の広さです。どの島にも数字は1つだけ。", "島どうしは、たてと横でとなり合いません（ななめはよい）。", "ぬったマスは海で、すべてひと続き。2×2のかたまりの海はできません。"],
    icon: `<path class="i-fill" d="M3 3h18v18H3z"/><path class="i-land" d="M6 6h6v4H6zM14 12h4v6h-4z"/>`,
    label: (value) => (value ? "海" : "島"),
    model: (p) => {
      const clue = islandClues(p);
      const adj = near4(p.w, p.h);
      return model(clue.map((size) => (size ? NO : EITHER)), [
        islands(clue, adj, "島の広さ"),
        ...blocks2(p.w, p.h).map((cells) => count(cells, "海が2×2にならないこと", 0, 3)),
        connected(clue.map((_, cell) => cell), adj, "海がつながること", 2),
      ]);
    },
    under: (p) => grid(p.w, p.h),
    mark: (value, x, y, cell, p) => (p.c![cell] !== "0" ? "" : value ? `<rect class="sea" x="${x - U / 2 + 1}" y="${y - U / 2 + 1}" width="${U - 2}" height="${U - 2}"/>` : dot(x, y)),
    over: (p) => islandClues(p).map((size, cell) => (size ? text(...mid(cell, p.w), size, "clue", 21) : "")).join(""),
  },
];

function longest(lines: number[][], p: Puzzle): number {
  const s = answer(p);
  return Math.max(1, ...lines.map((cells) => blocksOf(cells.map((cell) => s[cell]!)).length));
}
