import { cellRect, cellTint, colsOf, counts, cross, flags, type Game, grid, mid, model, near4, near8, paintMark, type Puzzle, range, regionsOf, rooms, rowsOf, sides, blocks2, text, type Tones, U, walls } from "./base.ts";
import { type Con, tag } from "./engine.ts";
import { bands, count, EITHER, fleet, NO, pair, sequence, twoIn } from "./rules.ts";

const answer = (p: Puzzle) => [...p.s].map((char) => parseInt(char, 36));
const yesNo = () => [1, 0];
const total = (s: number[], cells: number[], value = 1) => cells.filter((cell) => s[cell] === value).length;
const base = { group: "place", kind: "place", values: yesNo } as const;
/** Two cells that can't both hold one: placing the first rules the second out by itself. */
const notBoth = (a: number, b: number, why: string) => tag(pair(a, b, why, (x, y) => !(x === 1 && y === 1)), { sweep: true });
const lines = (p: Puzzle, what: string, name = "") => [
  ...rowsOf(p.w, p.h).map((cells, y) => tag(count(cells, `この横1行には、${what}${total(answer(p), cells)}${name}あります。`, total(answer(p), cells)), { clue: `r${y}`, sweep: true })),
  ...colsOf(p.w, p.h).map((cells, x) => tag(count(cells, `この縦1列には、${what}${total(answer(p), cells)}${name}あります。`, total(answer(p), cells)), { clue: `c${x}`, sweep: true })),
];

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
    [...isOpen].map((cell) => around(cell, list[cell]!)).concat(tag(count(range(0, s.length - 1), `地雷は、ぜんぶで${total(s, range(0, s.length - 1))}個です。`, total(s, range(0, s.length - 1))), { quiet: true })),
  );
}
const mineUnder = (p: Puzzle) =>
  grid(p.w, p.h) + [...p.s].map((_, cell) => `<rect class="lid" x="${(cell % p.w) * U + 2}" y="${Math.floor(cell / p.w) * U + 2}" width="${U - 4}" height="${U - 4}" rx="4"/>`).join("");
/** 0 open, 1 flag, 2 a mine that went off. */
const mineMark = (value: number, x: number, y: number, cell: number, p: Puzzle) => {
  if (value === 1) return flag(x, y);
  if (value === 2) return `${cellRect(cell, p.w, "blast", 0.8)}<circle class="mine" cx="${x}" cy="${y}" r="8"/><path class="mine-spikes" d="M${x} ${y - 12}v24M${x - 12} ${y}h24M${x - 8.5} ${y - 8.5}l17 17M${x + 8.5} ${y - 8.5}l-17 17"/>`;
  return cellRect(cell, p.w, "open", 0.8);
};

const mineNumbers = (number: (p: Puzzle, cell: number) => number) => (p: Puzzle, state: readonly number[], tone: Tones) =>
  state
    .map((value, cell) => {
      const near = value === 0 ? number(p, cell) : 0;
      return value === 0 && (near > 0 || p.b) ? text(...mid(cell, p.w), near, `mine-number n${near} ${tone(`m${cell}`)}`, 23) : "";
    })
    .join("");
const mineTally = (p: Puzzle, state: readonly number[]) => `旗 ${state.filter((value) => value === 1 || value === 2).length} / ${total(answer(p), range(0, p.s.length - 1))}`;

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

/** Lengths of the finished ships: no blank cell touches them. */
function shipsOn(p: Puzzle, full: readonly number[]): number[] {
  const adj = near4(p.w, p.h);
  const seen = new Set<number>();
  return full.flatMap((value, start) => {
    if (value !== 1 || seen.has(start)) return [];
    const cells = new Set([start]);
    for (const cell of cells) for (const to of adj[cell]!) if (full[to] === 1) cells.add(to);
    for (const cell of cells) seen.add(cell);
    return [...cells].some((cell) => adj[cell]!.some((to) => full[to]! < 0)) ? [] : [cells.size];
  });
}

export const PLACE_GAMES: Game[] = [
  {
    ...base,
    kind: "mine",
    id: "jirai",
    name: "マインスイーパー",
    lead: "数字をヒントに、地雷のないマスをぜんぶひらきます。",
    icon: `<circle cx="12" cy="12.5" r="5.5" class="i-fill"/><path d="M12 4v17M3.5 12.5h17M6 6.5l12 12M18 6.5l-12 12"/>`,
    label: (value) => (value ? "地雷" : "安全"),
    model: (p, state) => {
      const s = answer(p);
      return mineModel(p, state, (cell, cells) => tag(count(cells, `「${total(s, cells)}」のまわりには、地雷が${total(s, cells)}個あります。`, total(s, cells)), { clue: `m${cell}` }));
    },
    under: mineUnder,
    mark: mineMark,
    over: mineNumbers((p, cell) => total(answer(p), near8(p.w, p.h)[cell]!)),
    tally: mineTally,
  },
  {
    ...base,
    kind: "mine",
    id: "usotsuki",
    name: "うそつきマイン",
    lead: "数字はどれも、本当の数より1多いか1少ないうそつきです。",
    icon: `<circle cx="12" cy="13" r="6" class="i-fill"/><path d="M12 7V4l3-1"/><path class="i-hole" d="M9.5 11.5v1M14.5 11.5v1M9.5 16.2q1.2-1.4 2.5 0t2.5 0"/>`,
    label: (value) => (value ? "地雷" : "安全"),
    model: (p, state) =>
      mineModel(p, state, (cell, cells) => {
        const shown = Number(p.b![cell]);
        const why = shown === 0 ? "「0」はうそなので、まわりの地雷は1個です。" : `「${shown}」はうそなので、まわりの地雷は${shown - 1}個か${shown + 1}個です。`;
        return tag(sequence(cells, why, 0, (sum, value) => (sum + value > shown + 1 ? -1 : sum + value), (sum) => Math.abs(sum - shown) === 1), { clue: `m${cell}` });
      }),
    under: mineUnder,
    mark: mineMark,
    over: mineNumbers((p, cell) => Number(p.b![cell])),
    tally: mineTally,
  },
  {
    ...base,
    kind: "pen",
    pens: [[1, "ぬる"], [0, "ぬらない"]],
    id: "mozaiku",
    name: "モザイクぬり",
    lead: "数字は、自分とまわりの9マスのうち、ぬるマスの数です。",
    icon: `<path d="M3 3h18v18H3zM9 3v18M15 3v18M3 9h18M3 15h18"/><path class="i-fill" d="M3 3h6v6H3zM15 3h6v6h-6zM9 15h6v6H9zM9 9h6v6H9z"/>`,
    label: (value) => (value ? "ぬる" : "ぬらない"),
    model: (p) => {
      const s = answer(p);
      const near = near8(p.w, p.h);
      return model(s.map(() => EITHER), s.flatMap((_, cell) => (p.c![cell] === "1" ? [tag(count([cell, ...near[cell]!], `「${total(s, [cell, ...near[cell]!])}」とそのまわりで、${total(s, [cell, ...near[cell]!])}マスをぬります。`, total(s, [cell, ...near[cell]!])), { clue: `m${cell}`, sweep: true })] : [])));
    },
    under: (p) => grid(p.w, p.h),
    mark: (value, x, y) => (value === 1 ? paintMark(1, x, y) : cellTint(x, y, "off")),
    over: (p, state, tone) => {
      const s = answer(p);
      const near = near8(p.w, p.h);
      return s.map((_, cell) => (p.c![cell] === "1" ? text(...mid(cell, p.w), total(s, [cell, ...near[cell]!]), `clue ${state[cell] === 1 ? "inverse" : ""} ${tone(`m${cell}`)}`, 20) : "")).join("");
    },
  },
  {
    ...base,
    id: "tento",
    name: "テントと木",
    lead: "木1本につき、テントを1つ、となりに張ります。",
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
          tag(sequence(
            [cell, ...mine.map(({ helper }) => helper)],
            "テントは、木1本につき1つ、縦か横のとなりに張ります。",
            0,
            (state, value, at) => (at === 0 ? value * 2 : value !== mine[at - 1]!.way ? state : state & 1 ? -1 : state + 1),
            (state) => state >> 1 === (state & 1),
          ), { quiet: true }),
        ];
      });
      return model(
        d,
        [
          ...lines(p, "テントが", "つ"),
          ...blocks2(p.w, p.h).map((cells) => tag(count(cells, "テントどうしは、ななめでもとなり合いません。", 0, 1), { sweep: true })),
          ...own,
        ],
        s.length,
      );
    },
    under: (p) => grid(p.w, p.h) + [...p.b!].map((char, cell) => (char === "1" ? cellTint(...mid(cell, p.w), "grass") + tree(...mid(cell, p.w)) : "")).join(""),
    over: (p, _, tone) => counts(p.w, p.h, (cell) => Number(p.s[cell]), tone),
    tally: (p, state) => `テント ${state.filter((value) => value === 1).length} / ${flags(p.b, p.s.length).filter(Boolean).length}`,
    mark: (value, x, y) => (value ? `<path class="tent" d="M${x - 13} ${y + 11}L${x} ${y - 12}L${x + 13} ${y + 11}z"/><path class="tent-door" d="M${x - 4} ${y + 11}L${x} ${y}L${x + 4} ${y + 11}z"/>` : cross(x, y)),
  },
  {
    ...base,
    id: "hoshi",
    name: "星2つ",
    lead: "横・縦・色分けのどれにも、星を2つずつ置きます。",
    icon: `<path class="i-fill" d="M8 3l1.6 3.6 3.9.4-2.9 2.6.8 3.9L8 11.5l-3.4 2 .8-3.9L2.5 7l3.9-.4zM17 11l1.3 3 3.2.3-2.4 2.2.7 3.200L17 18l-2.8 1.7.7-3.2-2.4-2.2 3.2-.300z"/>`,
    label: (value) => (value ? "星" : "置かない"),
    model: (p) => {
      const near = near8(p.w, p.h);
      const apart = (a: number, b: number) => !near[a]!.includes(b);
      const clears = (a: number, b: number) => [...near[a]!, ...near[b]!];
      const areas = regionsOf(p.r!);
      const [rows, cols] = [rowsOf(p.w, p.h), colsOf(p.w, p.h)];
      return model([...p.s].map(() => EITHER), [
        ...blocks2(p.w, p.h).map((cells) => tag(count(cells, "星どうしは、ななめでもとなり合いません。", 0, 1), { sweep: true })),
        ...rows.map((cells) => twoIn(cells, "この横1行には、星が2つ入ります。", apart, clears)),
        ...cols.map((cells) => twoIn(cells, "この縦1列には、星が2つ入ります。", apart, clears)),
        ...areas.map((cells) => twoIn(cells, "この色には、星が2つ入ります。", apart, clears)),
        bands(rows, areas, "明るい色は、どれもこの横の列におさまっています。そこの星は、その色で使いきります。"),
        bands(cols, areas, "明るい色は、どれもこの縦の列におさまっています。そこの星は、その色で使いきります。"),
      ]);
    },
    watch: (p) => [
      ...blocks2(p.w, p.h).map((cells) => tag(count(cells, "", 0, 1), { sweep: true })),
      ...[...rowsOf(p.w, p.h), ...colsOf(p.w, p.h), ...regionsOf(p.r!)].map((cells) => tag(count(cells, "", 2), { sweep: true, goal: true })),
    ],
    tally: (p, state) => `星 ${state.filter((value) => value === 1).length} / ${p.w * 2}`,
    under: (p) => rooms(p.w, p.h, p.r!),
    mark: (value, x, y) => (value ? `<path class="star" d="${star(x, y, 14)}"/>` : cross(x, y)),
  },
  {
    ...base,
    kind: "pen",
    pens: [[1, "船"], [0, "海"]],
    id: "fune",
    name: "かくれた船",
    lead: "外の数字をヒントに、下にならぶ船をぜんぶ見つけます。",
    icon: `<path class="i-fill" d="M3 15h18l-3 5H6z"/><path d="M12 15V4l6 8h-6"/>`,
    label: (value) => (value ? "船" : "海"),
    margin: () => [0.8, 0, 1.1, 0.8],
    model: (p) => {
      const s = answer(p);
      const { w } = p;
      return model(s.map((value, cell) => (p.g?.[cell] === "1" ? 1 << value : EITHER)), [
        ...lines(p, "船が", "マス"),
        ...blocks2(p.w, p.h).flatMap(([a, b, c, e]) => [notBoth(a!, e!, "船どうしは、ななめでもとなり合いません。"), notBoth(b!, c!, "船どうしは、ななめでもとなり合いません。")]),
        tag(fleet(w, p.h, shipsOf(p), "まだ見つかっていない船の長さを見ると、入る場所が決まります。"), { flaw: "下にない長さの船ができています。" }),
      ]);
    },
    under: (p) => grid(p.w, p.h),
    over: (p, full, tone) => {
      // The ships to find: one goes grey once it lies on the board with sea at both ends.
      const found = shipsOn(p, full);
      let x = 0;
      const y = p.h * U + 22;
      const dock = shipsOf(p).map((length) => {
        const at = found.indexOf(length);
        if (at >= 0) found.splice(at, 1);
        const out = `<rect class="ship ${at >= 0 ? "found" : ""}" x="${x}" y="${y - 6}" width="${length * 12}" height="12" rx="6"/>`;
        x += length * 12 + 9;
        return out;
      });
      return counts(p.w, p.h, (cell) => Number(p.s[cell]), tone) + dock.join("");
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
    lead: "あかりを置いて、白いマスをぜんぶ照らします。",
    icon: `<path class="i-fill" d="M12 3a6 6 0 00-3 11.200V17h6v-2.800A6 6 0 0012 3z"/><path d="M9.5 20h5M2 9h2M20 9h2"/>`,
    label: (value) => (value ? "あかり" : "置かない"),
    model: (p) => {
      const s = answer(p);
      const adj = near4(p.w, p.h);
      const cons: Con[] = [];
      for (const [cell, char] of [...p.b!].entries()) {
        if (char !== "." && p.c![cell] === "1") cons.push(tag(count(adj[cell]!, `「${total(s, adj[cell]!)}」の壁の縦横のとなりには、あかりが${total(s, adj[cell]!)}つあります。`, total(s, adj[cell]!)), { clue: `m${cell}`, sweep: true }));
        if (char !== ".") continue;
        const line = sight(p, cell);
        cons.push(tag(count([cell, ...line], "明るいマスのどこかにあかりがないと、照らされないマスが残ります。", 1, 9), { flaw: "照らせないマスができています。" }));
        for (const to of line) if (to > cell) cons.push(notBoth(cell, to, "あかりどうしは、向かい合って照らし合えません。"));
      }
      return model([...p.b!].map((char) => (char === "." ? EITHER : NO)), cons);
    },
    under: (p) => grid(p.w, p.h) + [...p.b!].map((char, cell) => (char === "." ? "" : cellRect(cell, p.w, "block"))).join(""),
    scene: (p, state) => {
      const lamps = state.flatMap((value, cell) => (value === 1 ? [cell] : []));
      return [...new Set(lamps.flatMap((cell) => [cell, ...sight(p, cell)]))].map((cell) => cellTint(...mid(cell, p.w), "lit")).join("");
    },
    mark: (value, x, y, cell, p) => {
      if (p.b![cell] !== ".") return "";
      return value ? `<circle class="lamp" cx="${x}" cy="${y}" r="11"/><path class="lamp-base" d="M${x - 4} ${y + 11}h8M${x - 2.5} ${y + 14.5}h5"/>` : cross(x, y);
    },
    over: (p, _, tone) => {
      const s = answer(p);
      const adj = near4(p.w, p.h);
      return [...p.b!].map((char, cell) => (char !== "." && p.c![cell] === "1" ? text(...mid(cell, p.w), total(s, adj[cell]!), `on-block ${tone(`m${cell}`)}`, 20) : "")).join("");
    },
  },
  {
    ...base,
    kind: "pen",
    pens: [[1, "磁石"], [0, "空き"]],
    id: "jishaku",
    name: "じしゃく",
    lead: "2マスの枠に、磁石を置くか、空けておくかを決めます。",
    icon: `<path class="i-fill" d="M3 7h9v10H3z"/><path d="M3 7h18v10H3z"/><path class="i-hole" d="M5.5 12h4M7.5 10v4"/><path d="M14.5 12h4"/>`,
    values: () => [1, 2, 0],
    label: (value) => ["空き", "＋", "−"][value]!,
    margin: () => [0.8, 0.8, 0.8, 0.8],
    model: (p) => {
      const s = answer(p);
      const cons = sides(p.w, p.h).map(([a, b]) => (p.r![a] === p.r![b] ? pair(a, b, "磁石は、片方が＋でもう片方が−です。空きなら、2マスとも空きです。", (x, y) => (x === 0 ? y === 0 : y === 3 - x)) : pair(a, b, "＋と＋、−と−は、縦横でとなり合えません。", (x, y) => x === 0 || x !== y)));
      for (const [all, name, key] of [[rowsOf(p.w, p.h), "横1行", "r"], [colsOf(p.w, p.h), "縦1列", "c"]] as const) {
        for (const [at, cells] of all.entries()) {
          cons.push(tag(count(cells, `この${name}には、＋が${total(s, cells, 1)}つあります。`, total(s, cells, 1), undefined, 2), { clue: `${key}${at}+` }));
          cons.push(tag(count(cells, `この${name}には、−が${total(s, cells, 2)}つあります。`, total(s, cells, 2), undefined, 4), { clue: `${key}${at}-` }));
        }
      }
      return model(s.map(() => 7), cons);
    },
    under: (p) => grid(p.w, p.h) + walls(p.w, p.h, p.r!),
    over: (p, _, tone) => {
      const s = answer(p);
      const off = U * 0.4;
      return (
        colsOf(p.w, p.h).map((cells, x) => text(x * U + U / 2, -off, total(s, cells, 1), `clue plus ${tone(`c${x}+`)}`, 18) + text(x * U + U / 2, p.h * U + off, total(s, cells, 2), `clue minus ${tone(`c${x}-`)}`, 18)).join("") +
        rowsOf(p.w, p.h).map((cells, y) => text(-off, y * U + U / 2, total(s, cells, 1), `clue plus ${tone(`r${y}+`)}`, 18) + text(p.w * U + off, y * U + U / 2, total(s, cells, 2), `clue minus ${tone(`r${y}-`)}`, 18)).join("") +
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
