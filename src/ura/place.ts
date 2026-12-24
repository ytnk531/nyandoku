import { cellRect, colsOf, counts, cross, dot, flags, type Game, grid, mid, model, near4, near8, paintMark, type Puzzle, range, regionsOf, rowsOf, sides, blocks2, text, U, walls } from "./base.ts";
import type { Con } from "./engine.ts";
import { bands, count, EITHER, fleet, NO, pair, sequence, twoIn } from "./rules.ts";

const answer = (p: Puzzle) => [...p.s].map((char) => parseInt(char, 36));
const yesNo = () => [1, 0];
const total = (s: number[], cells: number[], value = 1) => cells.filter((cell) => s[cell] === value).length;
const base = { group: "place", kind: "cycle", values: yesNo } as const;
const notBoth = (a: number, b: number, why: string) => pair(a, b, why, (x, y) => !(x === 1 && y === 1));

/** The cells a tap on `start` opens: a 0 opens its neighbors too. */
export function openFrom(p: Puzzle, start: number, opened: readonly number[] = []): number[] {
  const s = answer(p);
  const around = near8(p.w, p.h);
  const out = new Set([start]);
  // The liar's numbers never promise "nothing around", so there each cell opens alone.
  if (p.b) return [...out];
  for (const cell of out) if (total(s, around[cell]!) === 0) for (const to of around[cell]!) if (opened[to] !== 0) out.add(to);
  return [...out];
}

const flag = (x: number, y: number) => `<path class="flag" d="M${x - 5} ${y - 11}l13 5.5-13 5.5z"/><path class="pole" d="M${x - 5} ${y - 12}v23M${x - 10} ${y + 11}h12"/>`;

function mineModel(p: Puzzle, state: readonly number[] | undefined, around: (cell: number, cells: number[]) => Con) {
  const s = answer(p);
  const list = near8(p.w, p.h);
  const open = state ? range(0, s.length - 1).filter((cell) => state[cell] === 0) : p.o!.flatMap((cell) => openFrom(p, cell));
  const isOpen = new Set(open);
  return model(
    s.map((_, cell) => (isOpen.has(cell) ? NO : EITHER)),
    [...isOpen].map((cell) => around(cell, list[cell]!)).concat(count(range(0, s.length - 1), "残りの地雷の数", total(s, range(0, s.length - 1)))),
  );
}
const mineUnder = (p: Puzzle) =>
  grid(p.w, p.h) + [...p.s].map((_, cell) => `<rect class="lid" x="${(cell % p.w) * U + 2}" y="${Math.floor(cell / p.w) * U + 2}" width="${U - 4}" height="${U - 4}" rx="4"/>`).join("");
const mineMark = (number: (p: Puzzle, cell: number) => number) => (value: number, x: number, y: number, cell: number, p: Puzzle) => {
  if (value === 1) return flag(x, y);
  const near = number(p, cell);
  return `${cellRect(cell, p.w, "open", 0.8)}${near > 0 || p.b ? text(x, y, near, `mine-number n${near}`, 22) : ""}`;
};

const ORDER = [[0, -1], [-1, 0], [1, 0], [0, 1]] as const;
/** From a cell, along the four directions until a wall. */
export function sight(p: Puzzle, cell: number): number[] {
  const out: number[] = [];
  for (const [dx, dy] of ORDER) {
    let x = (cell % p.w) + dx;
    let y = Math.floor(cell / p.w) + dy;
    while (x >= 0 && y >= 0 && x < p.w && y < p.h && p.b![y * p.w + x] === ".") {
      out.push(y * p.w + x);
      x += dx;
      y += dy;
    }
  }
  return out;
}

export function shipsOf(p: Puzzle): number[] {
  const s = answer(p);
  const adj = near4(p.w, p.h);
  const seen = new Set<number>();
  const out: number[] = [];
  for (const [start, value] of s.entries()) {
    if (value !== 1 || seen.has(start)) continue;
    const cells = new Set([start]);
    for (const cell of cells) for (const to of adj[cell]!) if (s[to] === 1) cells.add(to);
    for (const cell of cells) seen.add(cell);
    out.push(cells.size);
  }
  return out.sort((a, b) => b - a);
}

export const PLACE_GAMES: Game[] = [
  {
    ...base,
    kind: "mine",
    id: "jirai",
    name: "マインスイーパー",
    lead: "運まかせの一手は、なし",
    rules: ["数字は、まわり8マスにある地雷の数。地雷のないマスをすべて開ければクリアです。", "どの盤も、開いた数字だけで最後まで進めます。勘で開ける場面はありません。", "旗は長押しか、下の「旗」に切りかえてから。"],
    icon: `<circle cx="12" cy="12.5" r="5.5" class="i-fill"/><path d="M12 4v17M3.5 12.5h17M6 6.5l12 12M18 6.5l-12 12"/>`,
    label: (value) => (value ? "地雷" : "安全"),
    model: (p, state) => {
      const s = answer(p);
      return mineModel(p, state, (_, cells) => count(cells, "この数字のまわり", total(s, cells)));
    },
    under: mineUnder,
    mark: mineMark((p, cell) => total(answer(p), near8(p.w, p.h)[cell]!)),
  },
  {
    ...base,
    kind: "mine",
    id: "usotsuki",
    name: "うそつき地雷",
    lead: "数字は必ず1だけずれている",
    rules: ["数字はどれも、まわり8マスの地雷の数より1多いか、1少ないかのどちらかです。正しい数は出ません。", "地雷のないマスをすべて開ければクリア。勘で開ける場面はありません。", "旗は長押しか、下の「旗」に切りかえてから。"],
    icon: `<circle cx="12" cy="13" r="6" class="i-fill"/><path d="M12 7V4l3-1"/><path class="i-hole" d="M9.5 11.5v1M14.5 11.5v1M9.5 16.2q1.2-1.4 2.5 0t2.5 0"/>`,
    label: (value) => (value ? "地雷" : "安全"),
    model: (p, state) =>
      mineModel(p, state, (cell, cells) => {
        const shown = Number(p.b![cell]);
        return sequence(cells, "この数字のまわり（1ずれ）", 0, (sum, value) => (sum + value > shown + 1 ? -1 : sum + value), (sum) => Math.abs(sum - shown) === 1);
      }),
    under: mineUnder,
    mark: mineMark((p, cell) => Number(p.b![cell])),
  },
  {
    ...base,
    id: "mozaiku",
    name: "モザイクぬり",
    lead: "自分もふくめて9マス",
    rules: ["数字は、そのマスとまわりをあわせた9マスのうち、ぬるマスの数です。", "すべての数字に合うようにぬります。"],
    icon: `<path d="M3 3h18v18H3zM9 3v18M15 3v18M3 9h18M3 15h18"/><path class="i-fill" d="M3 3h6v6H3zM15 3h6v6h-6zM9 15h6v6H9zM9 9h6v6H9z"/>`,
    label: (value) => (value ? "ぬる" : "ぬらない"),
    model: (p) => {
      const s = answer(p);
      const near = near8(p.w, p.h);
      return model(s.map(() => EITHER), s.flatMap((_, cell) => (p.c![cell] === "1" ? [count([cell, ...near[cell]!], "この数字の9マス", total(s, [cell, ...near[cell]!]))] : [])));
    },
    under: (p) => grid(p.w, p.h),
    mark: (value, x, y) => (value === 1 ? paintMark(1, x, y) : `<rect class="off" x="${x - U / 2 + 1.5}" y="${y - U / 2 + 1.5}" width="${U - 3}" height="${U - 3}"/>`),
    over: (p, state) => {
      const s = answer(p);
      const near = near8(p.w, p.h);
      return s.map((_, cell) => (p.c![cell] === "1" ? text(...mid(cell, p.w), total(s, [cell, ...near[cell]!]), state[cell] === 1 ? "clue inverse" : "clue", 20) : "")).join("");
    },
  },
  {
    ...base,
    id: "tento",
    name: "テントと木",
    lead: "木のとなりに、1張りずつ",
    rules: ["どの木にも、たてか横のとなりに自分のテントを1つ張ります。テントと木は同じ数です。", "テントどうしは、ななめでもとなり合いません。", "盤の外の数は、その行や列のテントの数です。"],
    icon: `<path class="i-fill" d="M13 20l5-10 5 10z"/><path d="M6 21v-5"/><circle cx="6" cy="10" r="5"/>`,
    label: (value) => (value ? "テント" : "張らない"),
    margin: () => [0.8, 0, 0, 0.8],
    model: (p) => {
      const s = answer(p);
      const adj = near4(p.w, p.h);
      const tree = flags(p.b, s.length);
      const trees = range(0, s.length - 1).filter((cell) => tree[cell]);
      // One helper per tree: which neighbor holds its tent.
      const d = [...s.map((_, cell) => (!tree[cell] && adj[cell]!.some((to) => tree[to]) ? EITHER : NO)), ...trees.map((cell) => adj[cell]!.reduce((mask, to, index) => (tree[to] ? mask : mask | (1 << index)), 0))];
      const own = s.flatMap((_, cell) => {
        if (d[cell] !== EITHER) return [];
        const mine = trees.flatMap((at, index) => (adj[at]!.includes(cell) ? [{ helper: s.length + index, way: adj[at]!.indexOf(cell) }] : []));
        return [
          sequence(
            [cell, ...mine.map(({ helper }) => helper)],
            "木1本にテント1つ",
            0,
            (state, value, at) => (at === 0 ? value * 2 : value !== mine[at - 1]!.way ? state : state & 1 ? -1 : state + 1),
            (state) => state >> 1 === (state & 1),
          ),
        ];
      });
      return model(
        d,
        [
          ...rowsOf(p.w, p.h).map((cells) => count(cells, "この行の数", total(s, cells))),
          ...colsOf(p.w, p.h).map((cells) => count(cells, "この列の数", total(s, cells))),
          ...blocks2(p.w, p.h).map((cells) => count(cells, "テントどうしが離れること", 0, 1)),
          ...own,
        ],
        s.length,
      );
    },
    under: (p) => grid(p.w, p.h) + counts(p.w, p.h, (cell) => Number(p.s[cell])) + [...p.b!].map((char, cell) => (char === "1" ? tree(...mid(cell, p.w)) : "")).join(""),
    mark: (value, x, y) => (value ? `<path class="tent" d="M${x - 13} ${y + 11}L${x} ${y - 12}L${x + 13} ${y + 11}z"/><path class="tent-door" d="M${x - 4} ${y + 11}L${x} ${y}L${x + 4} ${y + 11}z"/>` : dot(x, y)),
  },
  {
    ...base,
    id: "hoshi",
    name: "ほし2つ",
    lead: "にゃんどくの、もう一歩先",
    rules: ["どの行、どの列、どの太枠にも、星をちょうど2つ置きます。", "星どうしは、ななめでもとなり合いません。"],
    icon: `<path class="i-fill" d="M8 3l1.6 3.6 3.9.4-2.9 2.6.8 3.9L8 11.5l-3.4 2 .8-3.9L2.5 7l3.9-.4zM17 11l1.3 3 3.2.3-2.4 2.2.7 3.200L17 18l-2.8 1.7.7-3.2-2.4-2.2 3.2-.300z"/>`,
    label: (value) => (value ? "星" : "置かない"),
    model: (p) => {
      const near = near8(p.w, p.h);
      const apart = (a: number, b: number) => !near[a]!.includes(b);
      const clears = (a: number, b: number) => [...near[a]!, ...near[b]!];
      const areas = regionsOf(p.r!);
      const [rows, cols] = [rowsOf(p.w, p.h), colsOf(p.w, p.h)];
      return model([...p.s].map(() => EITHER), [
        ...blocks2(p.w, p.h).map((cells) => count(cells, "星どうしが離れること", 0, 1)),
        ...rows.map((cells) => twoIn(cells, "この行の星2つ", apart, clears)),
        ...cols.map((cells) => twoIn(cells, "この列の星2つ", apart, clears)),
        ...areas.map((cells) => twoIn(cells, "この太枠の星2つ", apart, clears)),
        bands(rows, areas, "いくつかの行と太枠の重なり"),
        bands(cols, areas, "いくつかの列と太枠の重なり"),
      ]);
    },
    under: (p) => grid(p.w, p.h) + walls(p.w, p.h, p.r!),
    mark: (value, x, y) => (value ? `<path class="star" d="${star(x, y, 14)}"/>` : dot(x, y)),
  },
  {
    ...base,
    id: "fune",
    name: "かくれた船",
    lead: "霧のなかの船団をさがす",
    rules: ["盤の下に並ぶ船を、すべて海に置きます。船はたてか横にまっすぐです。", "船どうしは、ななめでもとなり合いません。", "盤の外の数は、その行や列にある船のマスの数です。"],
    icon: `<path class="i-fill" d="M3 15h18l-3 5H6z"/><path d="M12 15V4l6 8h-6"/>`,
    label: (value) => (value ? "船" : "海"),
    margin: () => [0.8, 0, 1.1, 0.8],
    model: (p) => {
      const s = answer(p);
      const { w } = p;
      return model(s.map((value, cell) => (p.g?.[cell] === "1" ? 1 << value : EITHER)), [
        ...rowsOf(p.w, p.h).map((cells) => count(cells, "この行の数", total(s, cells))),
        ...colsOf(p.w, p.h).map((cells) => count(cells, "この列の数", total(s, cells))),
        ...blocks2(p.w, p.h).flatMap(([a, b, c, e]) => [notBoth(a!, e!, "船どうしが離れること"), notBoth(b!, c!, "船どうしが離れること")]),
        fleet(w, p.h, shipsOf(p), "残っている船の長さ"),
      ]);
    },
    under: (p) => {
      let x = 0;
      const y = p.h * U + 22;
      const dock = shipsOf(p).map((length) => {
        const out = `<rect class="ship" x="${x}" y="${y - 6}" width="${length * 12}" height="12" rx="6"/>`;
        x += length * 12 + 9;
        return out;
      });
      return grid(p.w, p.h) + counts(p.w, p.h, (cell) => Number(p.s[cell])) + dock.join("");
    },
    mark: (value, x, y, cell, p, state) => {
      if (value === 0) return `<path class="wave" d="M${x - 9} ${y}q4.5-5 9 0t9 0"/>`;
      const is = (dx: number, dy: number) => {
        const cx = (cell % p.w) + dx;
        const cy = Math.floor(cell / p.w) + dy;
        return cx >= 0 && cy >= 0 && cx < p.w && cy < p.h && state[cy * p.w + cx] === 1;
      };
      const reach = U / 2 + 0.5;
      const body = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) =>
        is(dx!, dy!) ? `<rect class="ship" x="${x + (dx! < 0 ? -reach : dx! > 0 ? 0 : -13)}" y="${y + (dy! < 0 ? -reach : dy! > 0 ? 0 : -13)}" width="${dx ? reach : 26}" height="${dy ? reach : 26}"/>` : "",
      );
      return `<circle class="ship" cx="${x}" cy="${y}" r="13"/>${body.join("")}`;
    },
  },
  {
    ...base,
    id: "akari",
    name: "あかりの部屋",
    lead: "照らしあわずに、くまなく",
    rules: ["白いマスにあかりを置き、すべての白いマスを照らします。あかりは、壁に当たるまでたてと横を照らします。", "あかりどうしは照らし合いません。", "壁の数字は、たてと横でとなり合うあかりの数です。"],
    icon: `<path class="i-fill" d="M12 3a6 6 0 00-3 11.200V17h6v-2.800A6 6 0 0012 3z"/><path d="M9.5 20h5M2 9h2M20 9h2"/>`,
    label: (value) => (value ? "あかり" : "置かない"),
    model: (p) => {
      const s = answer(p);
      const adj = near4(p.w, p.h);
      const cons: Con[] = [];
      for (const [cell, char] of [...p.b!].entries()) {
        if (char !== "." && p.c![cell] === "1") cons.push(count(adj[cell]!, "この壁の数字", total(s, adj[cell]!)));
        if (char !== ".") continue;
        const line = sight(p, cell);
        cons.push(count([cell, ...line], "このマスを照らすこと", 1, 9));
        for (const to of line) if (to > cell) cons.push(notBoth(cell, to, "照らし合わないこと"));
      }
      return model([...p.b!].map((char) => (char === "." ? EITHER : NO)), cons);
    },
    under: (p) => {
      const s = answer(p);
      const adj = near4(p.w, p.h);
      return grid(p.w, p.h) + [...p.b!].map((char, cell) => (char === "." ? "" : cellRect(cell, p.w, "block") + (p.c![cell] === "1" ? text(...mid(cell, p.w), total(s, adj[cell]!), "on-block", 20) : ""))).join("");
    },
    mark: (value, x, y, cell, p) => {
      if (p.b![cell] !== ".") return "";
      return value ? `<circle class="lamp" cx="${x}" cy="${y}" r="11"/>` : dot(x, y);
    },
    over: () => "",
  },
  {
    ...base,
    id: "jishaku",
    name: "じしゃく",
    lead: "プラスとマイナスと、空き",
    rules: ["太枠の2マスは1本の磁石。片方が＋でもう片方が−か、2マスとも空きです。", "同じ極は、たてと横でとなり合いません。", "左と上の数は＋の数、右と下の数は−の数です。"],
    icon: `<path class="i-fill" d="M3 7h9v10H3z"/><path d="M3 7h18v10H3z"/><path class="i-hole" d="M5.5 12h4M7.5 10v4"/><path d="M14.5 12h4"/>`,
    values: () => [1, 2, 0],
    label: (value) => ["空き", "＋", "−"][value]!,
    margin: () => [0.8, 0.8, 0.8, 0.8],
    model: (p) => {
      const s = answer(p);
      const cons = sides(p.w, p.h).map(([a, b]) => (p.r![a] === p.r![b] ? pair(a, b, "1本の磁石", (x, y) => (x === 0 ? y === 0 : y === 3 - x)) : pair(a, b, "同じ極が離れること", (x, y) => x === 0 || x !== y)));
      for (const [lines, name] of [[rowsOf(p.w, p.h), "この行"], [colsOf(p.w, p.h), "この列"]] as const) {
        for (const cells of lines) {
          cons.push(count(cells, `${name}の＋の数`, total(s, cells, 1), undefined, 2));
          cons.push(count(cells, `${name}の−の数`, total(s, cells, 2), undefined, 4));
        }
      }
      return model(s.map(() => 7), cons);
    },
    under: (p) => {
      const s = answer(p);
      const off = U * 0.4;
      return (
        grid(p.w, p.h) +
        walls(p.w, p.h, p.r!) +
        colsOf(p.w, p.h).map((cells, x) => text(x * U + U / 2, -off, total(s, cells, 1), "clue plus", 18) + text(x * U + U / 2, p.h * U + off, total(s, cells, 2), "clue minus", 18)).join("") +
        rowsOf(p.w, p.h).map((cells, y) => text(-off, y * U + U / 2, total(s, cells, 1), "clue plus", 18) + text(p.w * U + off, y * U + U / 2, total(s, cells, 2), "clue minus", 18)).join("") +
        text(-off, -off, "＋", "clue plus", 15) +
        text(p.w * U + off, p.h * U + off, "−", "clue minus", 15)
      );
    },
    mark: (value, x, y) =>
      value === 0 ? cross(x, y) : `<circle class="${value === 1 ? "pole-plus" : "pole-minus"}" cx="${x}" cy="${y}" r="13"/><path class="pole-sign" d="M${x - 6} ${y}h12${value === 1 ? `M${x} ${y - 6}v12` : ""}"/>`,
  },
];

function tree(x: number, y: number): string {
  return `<path class="trunk" d="M${x} ${y + 2}v11"/><circle class="tree" cx="${x}" cy="${y - 3}" r="10.5"/>`;
}
function star(x: number, y: number, r: number): string {
  return `${range(0, 9)
    .map((at) => {
      const reach = at % 2 ? r * 0.45 : r;
      const angle = (Math.PI * at) / 5 - Math.PI / 2;
      return `${at ? "L" : "M"}${(x + reach * Math.cos(angle)).toFixed(1)} ${(y + reach * Math.sin(angle)).toFixed(1)}`;
    })
    .join("")}z`;
}
