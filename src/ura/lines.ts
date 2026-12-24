
import { type Game, grid, mid, model, near4, type Puzzle, range, text, U } from "./base.ts";
import { tag } from "./engine.ts";
import { count, EITHER, joined, oneLoop, pair, rectangle, sequence } from "./rules.ts";

const answer = (p: Puzzle) => [...p.s].map((char) => parseInt(char, 36));

/** Edges between the corner points: all horizontal ones row by row, then the vertical ones. */
export function edgesOf(w: number, h: number): [number, number][] {
  const point = (x: number, y: number) => y * (w + 1) + x;
  return [
    ...range(0, h).flatMap((y) => range(0, w - 1).map((x): [number, number] => [point(x, y), point(x + 1, y)])),
    ...range(0, h - 1).flatMap((y) => range(0, w).map((x): [number, number] => [point(x, y), point(x, y + 1)])),
  ];
}
export function edgesAround(cell: number, w: number, h: number): number[] {
  const x = cell % w;
  const y = Math.floor(cell / w);
  const upright = (h + 1) * w;
  return [y * w + x, (y + 1) * w + x, upright + y * (w + 1) + x, upright + y * (w + 1) + x + 1];
}
/** The loop is stored as the cells inside it: an edge is drawn where inside meets outside. */
function loopOf(p: Puzzle): number[] {
  const drawn = edgesOf(p.w, p.h).map(() => 0);
  for (const [cell, char] of [...p.s].entries()) if (char === "1") for (const edge of edgesAround(cell, p.w, p.h)) drawn[edge]! ^= 1;
  return drawn;
}

/** Islands that see each other with nothing between, and which of those lines cross. */
export function bridges(p: Puzzle): { ends: [number, number][]; crossing: [number, number][] } {
  const at = new Map(p.o!.map((cell, index) => [cell, index]));
  const ends: [number, number][] = [];
  const cells: number[][] = [];
  for (const [index, cell] of p.o!.entries()) {
    for (const [step, room] of [[1, p.w - 1 - (cell % p.w)], [p.w, p.h - 1 - Math.floor(cell / p.w)]] as const) {
      const between: number[] = [];
      for (let far = 1; far <= room; far += 1) {
        const to = at.get(cell + step * far);
        if (to === undefined) {
          between.push(cell + step * far);
          continue;
        }
        ends.push([index, to]);
        cells.push(between);
        break;
      }
    }
  }
  const crossing = cells.flatMap((mine, a) => cells.slice(a + 1).flatMap((other, more) => (mine.some((cell) => other.includes(cell)) ? [[a, a + 1 + more] as [number, number]] : [])));
  return { ends, crossing };
}
const islandSum = (p: Puzzle, ends: [number, number][], island: number) => ends.reduce((sum, pairOf, line) => sum + (pairOf.includes(island) ? Number(p.s[line]) : 0), 0);

/** Where each rectangle's number stands: `o[id]` for id 0, 1, … as used in the answer. */
const areaOf = (p: Puzzle, id: number) => answer(p).filter((value) => value === id).length;

export const LINE_GAMES: Game[] = [
  {
    id: "wakka",
    name: "ひとつの輪",
    group: "line",
    kind: "edge",
    lead: "点と点をつないで、輪を1つ作ります。数字は、まわりに引く線の数です。",
    icon: `<path d="M5 5h8v5h6v9H9v-5H5z"/><circle cx="5" cy="5" r="1.6" class="i-fill"/><circle cx="19" cy="19" r="1.6" class="i-fill"/><circle cx="13" cy="10" r="1.6" class="i-fill"/>`,
    values: () => [1, 0],
    label: (value) => (value ? "線" : "引かない"),
    solution: loopOf,
    margin: () => [0.2, 0.2, 0.2, 0.2],
    model: (p) => {
      const ends = edgesOf(p.w, p.h);
      const s = loopOf(p);
      const points = (p.w + 1) * (p.h + 1);
      return model(ends.map(() => EITHER), [
        ...[...p.c!].flatMap((char, cell) => {
          const around = edgesAround(cell, p.w, p.h);
          const goal = around.filter((edge) => s[edge] === 1).length;
          return char === "1" ? [tag(count(around, goal ? `「${goal}」のまわりには、線を${goal}本引きます。` : "「0」のまわりには、線を引きません。", goal), { clue: `m${cell}`, sweep: true })] : [];
        }),
        ...range(0, points - 1).map((point) => {
          const here = ends.flatMap((pairOf, edge) => (pairOf.includes(point) ? [edge] : []));
          return tag(sequence(here, "線は、枝分かれも行き止まりもしません。どの点からも、2本出るか、1本も出ないかです。", 0, (sum, value) => (sum + value > 2 ? -1 : sum + value), (sum) => sum !== 1), { sweep: true });
        }),
        tag(oneLoop(points, ends, "ここをつなぐと、小さな輪がとじてしまいます。輪は、ぜんぶで1つです。"), { flaw: "輪が2つ以上に分かれています。" }),
      ]);
    },
    over: (p, _, tone) => {
      const s = loopOf(p);
      return [...p.c!].map((char, cell) => (char === "1" ? text(...mid(cell, p.w), edgesAround(cell, p.w, p.h).filter((edge) => s[edge] === 1).length, `clue ${tone(`m${cell}`)}`, 22) : "")).join("");
    },
    under: (p) => {
            const dots = range(0, (p.w + 1) * (p.h + 1) - 1).map((point) => `<circle class="peg" cx="${(point % (p.w + 1)) * U}" cy="${Math.floor(point / (p.w + 1)) * U}" r="3.2"/>`);
      return `<rect class="sheet" x="-8" y="-8" width="${p.w * U + 16}" height="${p.h * U + 16}"/>${dots.join("")}`;
    },
    mark: (value, x, y, edge, p) => {
      if (value === 0) return `<path class="cross" d="M${x - 4} ${y - 4}l8 8M${x + 4} ${y - 4}l-8 8"/>`;
      const flat = edge < (p.h + 1) * p.w;
      return `<path class="wire" d="M${x - (flat ? U / 2 : 0)} ${y - (flat ? 0 : U / 2)}${flat ? "h" : "v"}${U}"/>`;
    },
  },
  {
    id: "hashi",
    name: "島と橋",
    group: "line",
    kind: "bridge",
    lead: "数字の数だけ橋をかけて、すべての島をつなぎます。",
    icon: `<circle cx="5.5" cy="6" r="3.5"/><circle cx="18.5" cy="6" r="3.5"/><circle cx="5.5" cy="18" r="3.5"/><path d="M9 5h6M9 7h6M5.5 9.500v5"/>`,
    values: () => [1, 2],
    label: (value) => ["橋なし", "橋1本", "橋2本"][value]!,
    model: (p) => {
      const { ends, crossing } = bridges(p);
      return model(ends.map(() => 7), [
        ...p.o!.map((_, island) => {
          const goal = islandSum(p, ends, island);
          const lines = ends.flatMap((pairOf, line) => (pairOf.includes(island) ? [line] : []));
          return tag(sequence(lines, `「${goal}」の島からは、橋が${goal}本出ます。1方向には2本までです。`, 0, (sum, value) => (sum + value > goal ? -1 : sum + value), (sum) => sum === goal), { quiet: true });
        }),
        ...crossing.map(([a, b]) => pair(a, b, "橋は、ほかの橋と交差できません。", (x, y) => x === 0 || y === 0)),
        tag(joined(p.o!.length, ends, "この橋がないと、つながらない島ができてしまいます。"), { quiet: true }),
      ]);
    },
    under: (p) => `<rect class="sheet" width="${p.w * U}" height="${p.h * U}"/>`,
    mark: (value, x, y, line, p) => {
      const [a, b] = bridges(p).ends[line]!;
      const [ax, ay] = mid(p.o![a]!, p.w);
      const [bx, by] = mid(p.o![b]!, p.w);
      if (value === 0) return `<path class="cross" d="M${x - 4} ${y - 4}l8 8M${x + 4} ${y - 4}l-8 8"/>`;
      const off = value === 2 ? [-3.5, 3.5] : [0];
      return off.map((o) => `<path class="bridge" d="M${ax + (ax === bx ? o : 0)} ${ay + (ax === bx ? 0 : o)}L${bx + (ax === bx ? o : 0)} ${by + (ax === bx ? 0 : o)}"/>`).join("");
    },
    over: (p, state) => {
      const { ends } = bridges(p);
      return p.o!
        .map((cell, island) => {
          const [x, y] = mid(cell, p.w);
          const goal = islandSum(p, ends, island);
          const now = ends.reduce((sum, pairOf, line) => sum + (pairOf.includes(island) ? Math.max(0, state[line] ?? 0) : 0), 0);
          return `<circle class="${now === goal ? "island met" : now > goal ? "island over" : "island"}" cx="${x}" cy="${y}" r="15.5"/>${text(x, y, goal, "clue", 19)}`;
        })
        .join("");
    },
  },
  {
    id: "shikaku",
    name: "四角に切り分け",
    group: "line",
    kind: "rect",
    lead: "数字の広さの四角に、すき間なく切り分けます。",
    icon: `<path d="M3 3h18v18H3zM11 3v11M3 14h18M15 14v7"/>${text(7, 8.5, 6, "i-text", 8)}${text(16, 8.5, 8, "i-text", 8)}`,
    values: (p) => p.o!.map((_, id) => id),
    label: (value) => `四角${value + 1}`,
    model: (p) => {
      const cons = p.o!.map((spot, id) => tag(rectangle(p.w, p.h, id, spot, areaOf(p, id), p.o!.filter((other) => other !== spot), `この「${areaOf(p, id)}」を1つだけ入れて、${areaOf(p, id)}マスの四角を作ります。`), { quiet: true }));
      const d = [...p.s].map(() => 0);
      for (const [id, con] of cons.entries()) for (const cell of con.v) d[cell]! |= 1 << id;
      for (const [id, spot] of p.o!.entries()) d[spot] = 1 << id;
      return model(d, cons);
    },
    under: (p) => grid(p.w, p.h),
    mark: (value, x, y, cell, p, state) => {
      const adj = near4(p.w, p.h);
      const same = (to: number) => adj[cell]!.includes(to) && state[to] === value;
      const left = x - U / 2;
      const top = y - U / 2;
      let path = "";
      if (!same(cell - p.w)) path += `M${left} ${top}h${U}`;
      if (!same(cell + p.w)) path += `M${left} ${top + U}h${U}`;
      if (!same(cell - 1)) path += `M${left} ${top}v${U}`;
      if (!same(cell + 1)) path += `M${left + U} ${top}v${U}`;
      return `<rect class="plot p${value % 4}" x="${left}" y="${top}" width="${U}" height="${U}"/><path class="cut" d="${path}"/>`;
    },
    // A rectangle of the wrong size stays red until it is redrawn.
    flaws: (p, state) => p.o!.flatMap((_, id) => {
      const cells = [...state.keys()].filter((cell) => state[cell] === id);
      return cells.length === 0 || cells.length === areaOf(p, id) ? [] : cells;
    }),
    over: (p) => p.o!.map((cell, id) => text(...mid(cell, p.w), areaOf(p, id), "clue", 21)).join(""),
  },
];

