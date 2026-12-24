import { blocks2, cellTint, colsOf, counts, cross, dot, type Game, grid, mid, model, near4, paintMark, type Puzzle, regionsOf, rooms, rowsOf, sides, startWith, text, U, walls } from "./base.ts";
import { type Con, tag } from "./engine.ts";
import { connected, count, EITHER, islands, NO, noRepeats, pair, sequence, twoIn } from "./rules.ts";

const answer = (p: Puzzle) => [...p.s].map((char) => parseInt(char, 36));
const total = (s: number[], cells: number[]) => cells.filter((cell) => s[cell] === 1).length;
const base = { group: "paint", kind: "pen", pens: [[1, "ぬる"], [0, "ぬらない"]] as [number, string][], values: () => [1, 0], label: (value: number) => (value ? "ぬる" : "ぬらない"), mark: paintMark } satisfies Partial<Game>;
const notBoth = (a: number, b: number, why: string) => tag(pair(a, b, why, (x, y) => !(x === 1 && y === 1)), { sweep: true });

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
const roomLabel = (cell: number, w: number, value: number, dark: boolean, tone: string) =>
  `<text class="clue ${dark ? "inverse" : ""} ${tone}" x="${(cell % w) * U + 6}" y="${Math.floor(cell / w) * U + 16}" font-size="14">${value}</text>`;

function closedIslands(p: Puzzle, state: readonly number[]): number[] {
  const adj = near4(p.w, p.h);
  return islandClues(p).flatMap((size, start) => {
    if (!size) return [];
    const cells = new Set([start]);
    for (const cell of cells) for (const to of adj[cell]!) if (state[to] !== 1) cells.add(to);
    return cells.size === size ? [...cells] : [];
  });
}

export const PAINT_GAMES: Game[] = [
  {
    ...base,
    id: "oekaki",
    name: "お絵かきロジック",
    lead: "外の数字のとおりにマスをぬると、絵が出てきます。",
    icon: `<path class="i-fill" d="M3 6h4v4H3zM17 6h4v4h-4zM7 10h10v4H7zM3 10h4v4H3zM17 10h4v4h-4zM7 14h10v4H7z"/>`,
    margin: (p) => [longest(colsOf(p.w, p.h), p) * 0.5 + 0.1, 0, 0, longest(rowsOf(p.w, p.h), p) * 0.36 + 0.2],
    model: (p) => {
      const s = answer(p);
      const lines = (list: number[][], name: string, key: string) =>
        list.map((cells, at) => {
          const blocks = blocksOf(cells.map((cell) => s[cell]!));
          const why = blocks.length === 0 ? `この${name}には、ぬるマスがありません。` : blocks.length === 1 ? `この${name}では、${blocks[0]}マスを続けてぬります。` : `この${name}では、${blocks.join("、")}マスの順に、間を1マス以上あけてぬります。`;
          return tag(runsCon(cells, blocks, why), { clue: `${key}${at}`, sweep: true });
        });
      return model(s.map(() => EITHER), [...lines(rowsOf(p.w, p.h), "横1行", "r"), ...lines(colsOf(p.w, p.h), "縦1列", "c")]);
    },
    under: (p) => {
      let fives = "";
      for (let x = 5; x < p.w; x += 5) fives += `M${x * U} 0V${p.h * U}`;
      for (let y = 5; y < p.h; y += 5) fives += `M0 ${y * U}H${p.w * U}`;
      return `${grid(p.w, p.h)}<path class="medium" d="${fives}"/>`;
    },
    over: (p, _, tone) => {
      const s = answer(p);
      const of = (cells: number[]) => {
        const list = blocksOf(cells.map((cell) => s[cell]!));
        return (list.length ? list : [0]).toReversed();
      };
      return (
        colsOf(p.w, p.h).map((cells, x) => of(cells).map((value, at) => text(x * U + U / 2, -U * (0.3 + at * 0.5), value, `clue ${tone(`c${x}`)}`, 17)).join("")).join("") +
        rowsOf(p.w, p.h).map((cells, y) => of(cells).map((value, at) => text(-U * (0.26 + at * 0.36), y * U + U / 2, value, `clue ${tone(`r${y}`)}`, 17)).join("")).join("")
      );
    },
  },
  {
    ...base,
    kind: "cycle",
    pens: undefined,
    id: "shirokuro",
    name: "白黒ならべ",
    lead: "同じ色を3つ続けずに、白と黒を同じ数ずつ入れます。",
    icon: `<circle cx="7" cy="7" r="4" class="i-fill"/><circle cx="17" cy="7" r="4"/><circle cx="7" cy="17" r="4"/><circle cx="17" cy="17" r="4" class="i-fill"/>`,
    label: (value) => (value ? "黒" : "白"),
    model: (p) =>
      model(startWith(p, EITHER), [
        ...[...rowsOf(p.w, p.h).map((cells) => [cells, "横1行"] as const), ...colsOf(p.w, p.h).map((cells) => [cells, "縦1列"] as const)].flatMap(([cells, name]) => [
          ...cells.slice(2).map((_, at) => count(cells.slice(at, at + 3), "同じ色は、3つ続けて置けません。", 1, 2)),
          tag(count(cells, `この${name}には、白と黒が${cells.length / 2}つずつ入ります。`, cells.length / 2), { goal: true, flaw: `白と黒の数がそろわない${name}があります。` }),
        ]),
      ]),
    under: (p) => grid(p.w, p.h),
    mark: (value, x, y) => `<circle class="${value ? "stone black" : "stone"}" cx="${x}" cy="${y}" r="13.5"/>`,
  },
  {
    ...base,
    id: "suisou",
    name: "水そう",
    lead: "水そうに水をためます。外の数字は、水が入るマスの数です。",
    icon: `<path d="M3 4v16h18V4"/><path class="i-fill" d="M3 12q3-3 6 0t6 0 6 0v8H3z"/>`,
    label: (value) => (value ? "水" : "空"),
    margin: () => [0.8, 0, 0, 0.8],
    model: (p) => {
      const s = answer(p);
      const tanks = regionsOf(p.r!).flatMap((cells) => cells.slice(1).map((cell, at) => {
        const before = cells[at]!;
        const level = Math.floor(before / p.w) === Math.floor(cell / p.w);
        return tag(pair(before, cell, "水は下からたまり、同じ水そうなら同じ高さにそろいます。", level ? (x, y) => x === y : (x, y) => x <= y), { quiet: true });
      }));
      return model(s.map(() => EITHER), [
        ...tanks,
        ...rowsOf(p.w, p.h).map((cells, y) => tag(count(cells, `この横1行には、水が${total(s, cells)}マス入ります。`, total(s, cells)), { clue: `r${y}`, sweep: true })),
        ...colsOf(p.w, p.h).map((cells, x) => tag(count(cells, `この縦1列には、水が${total(s, cells)}マス入ります。`, total(s, cells)), { clue: `c${x}`, sweep: true })),
      ]);
    },
    under: (p) => grid(p.w, p.h),
    over: (p, _, tone) => walls(p.w, p.h, p.r!) + counts(p.w, p.h, (cell) => Number(p.s[cell]), tone),
    pens: [[1, "水"], [0, "空"]],
    mark: (value, x, y, cell, p, state) => {
      if (!value) return cross(x, y);
      const above = cell - p.w;
      const surface = !(above >= 0 && p.r![above] === p.r![cell] && state[above] === 1);
      const [left, top] = [x - U / 2, y - U / 2];
      return `<rect class="water" x="${left}" y="${top + (surface ? 5 : 0)}" width="${U}" height="${U - (surface ? 5 : 0)}"/>${surface ? `<path class="ripple" d="M${left} ${top + 6}q5 -4 10 0t10 0t10 0t10 0"/>` : ""}`;
    },
  },
  {
    ...base,
    id: "futago",
    name: "ふたごぬり",
    lead: "2マス組をぬって、どの色にもぬったマスを2つずつ作ります。",
    icon: `<path d="M3 3h18v18H3zM12 3v18"/><path class="i-fill" d="M8 6h8v4H8zM5 13h4v6H5z"/>`,
    model: (p) => {
      const adj = near4(p.w, p.h);
      return model([...p.s].map(() => EITHER), [
        ...regionsOf(p.r!).map((cells) =>
          twoIn(
            cells,
            "この色では、ちょうど2マスをぬります。",
            // Side by side they are a pair already; apart, each needs a partner in another area.
            (a, b, d) => adj[a]!.includes(b) || [a, b].every((cell) => adj[cell]!.some((to) => p.r![to] !== p.r![cell] && d[to]! & 2)),
            (a, b) => (adj[a]!.includes(b) ? [...adj[a]!, ...adj[b]!] : []),
          ),
        ),
        ...adj.map((list, cell) =>
          tag(sequence([cell, ...list], "ぬるマスは、縦か横に2つでひと組です。3つはつながりません。", 0, (state, value, at) => (at === 0 ? (value ? 1 : 9) : state === 9 ? 9 : value === 0 ? state : state === 1 ? 2 : -1), (state) => state === 9 || state === 2), { sweep: true }),
        ),
      ]);
    },
    watch: (p) => {
      const adj = near4(p.w, p.h);
      return [
        ...regionsOf(p.r!).map((cells) => tag(count(cells, "", 2), { sweep: true, goal: true })),
        // Three joined, or a pair with something against it. A lone cell is just not finished yet.
        ...adj.map((list, cell) => tag(sequence([cell, ...list], "", 0, (state, value, at) => (at === 0 ? (value ? 1 : 9) : state === 9 ? 9 : value === 0 ? state : state === 1 ? 2 : -1), (state) => state === 9 || state === 2), { sweep: true })),
      ];
    },
    under: (p) => rooms(p.w, p.h, p.r!),
  },
  {
    ...base,
    pens: [[1, "消す"], [0, "残す"]],
    id: "kaburi",
    name: "かぶり消し",
    lead: "横や縦でかぶっている数字を、ぬりつぶして消します。",
    icon: `<path d="M3 7h18v10H3zM9 7v10M15 7v10"/><path class="i-fill" d="M9 7h6v10H9z"/>${text(6, 12.5, 4, "i-text", 8)}${text(18, 12.5, 4, "i-text", 8)}`,
    label: (value) => (value ? "消す" : "残す"),
    model: (p) => {
      const numbers = [...p.b!].map(Number);
      const line = (why: string) => (cells: number[]) => tag(noRepeats(cells, cells.map((cell) => numbers[cell]!), why), { quiet: true });
      return model([...p.s].map(() => EITHER), [
        ...rowsOf(p.w, p.h).map(line("この横1行に、同じ数字は1つしか残せません。")),
        ...colsOf(p.w, p.h).map(line("この縦1列に、同じ数字は1つしか残せません。")),
        ...sides(p.w, p.h).map(([a, b]) => notBoth(a, b, "ぬったマスどうしは、縦横でとなり合えません。")),
        tag(connected([...p.s].map((_, cell) => cell), near4(p.w, p.h), "ここをぬると、白いマスが2つに分かれてしまいます。", NO), { flaw: "白いマスが、とちゅうで切れています。" }),
      ]);
    },
    under: (p) => grid(p.w, p.h),
    mark: (value, x, y) => (value ? paintMark(1, x, y) : `<circle class="keep" cx="${x}" cy="${y}" r="15"/>`),
    flaws: (p, state) =>
      [...rowsOf(p.w, p.h), ...colsOf(p.w, p.h)].flatMap((cells) => {
        const kept = cells.filter((cell) => state[cell] === 0);
        return kept.filter((cell) => kept.some((other) => other !== cell && p.b![other] === p.b![cell]));
      }),
    // A number still doubled in its row or column stands out; one already alone steps back.
    over: (p, state) => {
      const double = new Set([...rowsOf(p.w, p.h), ...colsOf(p.w, p.h)].flatMap((cells) => cells.filter((cell) => state[cell] !== 1 && cells.some((other) => other !== cell && state[other] !== 1 && p.b![other] === p.b![cell]))));
      return [...p.b!].map((char, cell) => text(...mid(cell, p.w), char, state[cell] === 1 ? "clue faded" : double.has(cell) ? "clue doubled" : "clue", 21)).join("");
    },
  },
  {
    ...base,
    id: "heya",
    name: "部屋ぬり",
    lead: "部屋の数字の数だけ、となり合わないようにぬります。",
    icon: `<path d="M3 3h18v18H3zM3 11h11V3M14 11v10"/><path class="i-fill" d="M4 4h4v4H4zM16 14h4v4h-4zM8 12h4v4H8z"/>`,
    model: (p) => {
      const s = answer(p);
      return model(s.map(() => EITHER), [
        ...regionsOf(p.r!).flatMap((cells, index) => (p.c![index] === "1" ? [tag(count(cells, `この部屋では、${total(s, cells)}マスをぬります。`, total(s, cells)), { clue: `g${index}`, sweep: true })] : [])),
        ...sides(p.w, p.h).map(([a, b]) => notBoth(a, b, "ぬったマスどうしは、縦横でとなり合えません。")),
        ...threeRooms(p).map((cells) => tag(count(cells, "白いマスは、まっすぐ3つの部屋に続けられません。どこかをぬります。", 1, cells.length), { flaw: "白いマスが、まっすぐ3つの部屋に続いています。" })),
        tag(connected(s.map((_, cell) => cell), near4(p.w, p.h), "ここをぬると、白いマスが2つに分かれてしまいます。", NO), { flaw: "白いマスが、とちゅうで切れています。" }),
      ]);
    },
    under: (p) => rooms(p.w, p.h, p.r!),
    over: (p, state, tone) => {
      const s = answer(p);
      return regionsOf(p.r!).map((cells, index) => (p.c![index] === "1" ? roomLabel(cells[0]!, p.w, total(s, cells), state[cells[0]!] === 1, tone(`g${index}`)) : "")).join("");
    },
  },
  {
    ...base,
    pens: [[1, "海"], [0, "島"]],
    id: "shima",
    name: "島と海",
    lead: "数字の広さの白い島を残して、まわりの海をぬります。",
    icon: `<path class="i-fill" d="M3 3h18v18H3z"/><path class="i-land" d="M6 6h6v4H6zM14 12h4v6h-4z"/>`,
    label: (value) => (value ? "海" : "島"),
    model: (p) => {
      const clue = islandClues(p);
      const adj = near4(p.w, p.h);
      return model(clue.map((size) => (size ? NO : EITHER)), [
        tag(islands(clue, adj, "数字は、その島の広さです。島どうしは、縦横でとなり合えません。"), { flaw: "数字の広さに合わない島があります。" }),
        ...blocks2(p.w, p.h).map((cells) => count(cells, "海は、2×2のかたまりにできません。", 0, 3)),
        tag(connected(clue.map((_, cell) => cell), adj, "海はぜんぶつながります。ここをふさぐと、海が2つに分かれます。", 2), { flaw: "海が、とちゅうで切れています。" }),
      ]);
    },
    under: (p) => grid(p.w, p.h),
    mark: (value, x, y, cell, p) => (p.c![cell] !== "0" ? "" : value ? `<rect class="sea" x="${x - U / 2 - 0.3}" y="${y - U / 2 - 0.3}" width="${U + 0.6}" height="${U + 0.6}"/>` : dot(x, y)),
    // An island turns green once the sea around it is closed and its size is right.
    scene: (p, state) => closedIslands(p, state).map((cell) => cellTint(...mid(cell, p.w), "land")).join(""),
    over: (p) => islandClues(p).map((size, cell) => (size ? text(...mid(cell, p.w), size, "clue", 21) : "")).join(""),
  },
];

function longest(lines: number[][], p: Puzzle): number {
  const s = answer(p);
  return Math.max(1, ...lines.map((cells) => blocksOf(cells.map((cell) => s[cell]!)).length));
}
