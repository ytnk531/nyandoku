/**
 * Makes the boards of ねこの裏口: `npx tsx scripts/ura/make.ts [game…]` writes
 * src/ura/packs/<game>.json, 10 boards for each of the three levels. A board is kept only when
 * src/ura/engine.ts solves it by deduction alone, which also proves it has one answer: easy and
 * normal boards need no "suppose this", hard ones a few short ones. The seed is fixed, so a rerun gives nearly the same boards (slow games stop on a time limit).
 */
import { writeFileSync } from "node:fs";
import { flags, type Game, LETTERS, near4, near8, type Puzzle, range, regionsOf, rowsOf, sides } from "../../src/ura/base.ts";
import { answers, type Con, type Model, solve } from "../../src/ura/engine.ts";
import { gameById, GAMES, LEVELS, PER_LEVEL } from "../../src/ura/games.ts";
import { bridges } from "../../src/ura/lines.ts";
import { boxes, runs } from "../../src/ura/numbers.ts";
import { blocksOf } from "../../src/ura/paint.ts";
import { openFrom } from "../../src/ura/place.ts";
import { count, different, pair } from "../../src/ura/rules.ts";
import { effort, MAX_PROBES } from "./effort.ts";
import { pictures } from "./pictures.ts";

let seed = 1;
const random = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const below = (n: number) => Math.floor(random() * n);
const pick = <T>(list: readonly T[]): T => list[below(list.length)]!;
const shuffle = <T>(list: readonly T[]): T[] => {
  const out = [...list];
  for (let at = out.length - 1; at > 0; at -= 1) {
    const to = below(at + 1);
    [out[at], out[to]] = [out[to]!, out[at]!];
  }
  return out;
};
const text = (values: readonly (number | boolean)[]) => values.map((value) => Number(value).toString(36)).join("");
const letters = (values: readonly number[]) => values.map((value) => LETTERS[value]!).join("");
const ones = (length: number) => "1".repeat(length);

type Level = 0 | 1 | 2;

/** Takes away clues ("1" → "0") one by one while the board still solves. */
function strip(game: Game, p: Puzzle, keys: ("g" | "c")[], level: Level, keep = 0): Puzzle | null {
  const out = { ...p };
  const order = keys.flatMap((key) => shuffle(range(0, p[key]!.length - 1)).map((at) => [key, at] as const));
  const drop = (allow: number, stop: number) => {
    let left = keys.reduce((sum, key) => sum + [...out[key]!].filter((char) => char === "1").length, 0);
    for (const [key, at] of order) {
      if (left <= stop) return;
      if (out[key]![at] !== "1") continue;
      const before = out[key]!;
      out[key] = `${before.slice(0, at)}0${before.slice(at + 1)}`;
      if (effort(game, out, allow) === null) out[key] = before;
      else left -= 1;
    }
  };
  if (effort(game, out, level === 2 ? MAX_PROBES : 0) === null) return null;
  drop(0, keep);
  if (level === 2) drop(MAX_PROBES, keep);
  return out;
}

/** A random full answer of a model. */
const fill = (cons: Con[], d: number[]): number[] | null => {
  const model: Model = { d, cons, n: d.length };
  const found = answers(model, 1, random, { nodes: 4000 })[0];
  return found ? found.map((mask) => 31 - Math.clz32(mask)) : null;
};
const all = (n: number) => 2 ** (n + 1) - 2;
function latin(n: number, areas = ""): number[] | null {
  const lines = [...rowsOf(n, n), ...rowsOf(n, n).map((_, x) => range(0, n - 1).map((y) => y * n + x)), ...(areas ? regionsOf(areas) : [])];
  return fill(lines.map((cells) => different(cells, "", all(n))), new Array<number>(n * n).fill(all(n)));
}

/** Splits the board into connected areas of the wanted sizes, or null when it gets stuck. */
function areas(w: number, h: number, size: () => number, least = 1): string | null {
  const adj = near4(w, h);
  const owner = new Array<number>(w * h).fill(-1);
  let id = 0;
  for (;;) {
    const free = owner.flatMap((value, cell) => (value < 0 ? [cell] : []));
    if (free.length === 0) break;
    // Start where there is least room, so no single cells are left behind.
    const room = (cell: number) => adj[cell]!.filter((to) => owner[to]! < 0).length;
    const tight = Math.min(...free.map(room));
    const cells = [pick(free.filter((cell) => room(cell) === tight))];
    owner[cells[0]!] = id;
    const goal = size();
    while (cells.length < goal) {
      const next = cells.flatMap((cell) => adj[cell]!.filter((to) => owner[to]! < 0));
      if (next.length === 0) break;
      const to = pick(next);
      owner[to] = id;
      cells.push(to);
    }
    if (cells.length < least) return null;
    id += 1;
  }
  return id > LETTERS.length ? null : letters(owner);
}
const evenAreas = (n: number) => areas(n, n, () => n, n);

/** Rectangles that tile the board. */
function tiles(w: number, h: number, biggest: number, longest: number): number[] | null {
  const owner = new Array<number>(w * h).fill(-1);
  let id = 0;
  for (let cell = owner.indexOf(-1); cell >= 0; cell = owner.indexOf(-1)) {
    const x = cell % w;
    const y = Math.floor(cell / w);
    let room = 0;
    while (x + room < w && owner[cell + room]! < 0) room += 1;
    const shapes: [number, number][] = [];
    for (let wide = 1; wide <= Math.min(room, longest); wide += 1) for (let tall = 1; tall <= Math.min(h - y, longest); tall += 1) if (wide * tall > 1 && wide * tall <= biggest) shapes.push([wide, tall]);
    if (shapes.length === 0) return null;
    const [wide, tall] = pick(shapes);
    for (let dy = 0; dy < tall; dy += 1) for (let dx = 0; dx < wide; dx += 1) owner[cell + dy * w + dx] = id;
    id += 1;
  }
  return owner;
}

/** Grows every black cell into an area, then pairs neighboring areas up: two blacks in each. */
function pairedAreas(w: number, h: number, black: number[]): string | null {
  const adj = near4(w, h);
  const owner = new Array<number>(w * h).fill(-1);
  for (const [id, cell] of black.entries()) owner[cell] = id;
  const parent = black.map(() => -1);
  let merged = 0;
  // Pair first, along short paths, so paired blacks sit near each other.
  for (const id of shuffle(range(0, black.length - 1))) {
    if (parent[id]! >= 0) continue;
    const start = black[id]!;
    const from = new Map([[start, -1]]);
    let goal = -1;
    for (const cell of from.keys()) {
      for (const to of shuffle(adj[cell]!)) {
        if (from.has(to)) continue;
        const other = owner[to]!;
        if (other >= 0) {
          if (black[other] !== to || parent[other]! >= 0 || other === id) continue;
          from.set(to, cell);
          goal = to;
          break;
        }
        from.set(to, cell);
      }
      if (goal >= 0) break;
    }
    if (goal < 0) return null;
    const other = owner[goal]!;
    parent[id] = merged;
    parent[other] = merged;
    merged += 1;
    for (let cell = from.get(goal)!; cell !== start; cell = from.get(cell)!) owner[cell] = id;
  }
  const out = owner.map((id) => (id < 0 ? -1 : parent[id]!));
  grow(out, adj);
  return letters(out);
}
function grow(owner: number[], adj: number[][]) {
  while (owner.includes(-1)) {
    const edge = owner.flatMap((id, cell) => (id < 0 && adj[cell]!.some((to) => owner[to]! >= 0) ? [cell] : []));
    const cell = pick(edge);
    owner[cell] = pick(adj[cell]!.filter((to) => owner[to]! >= 0).map((to) => owner[to]!));
  }
}
const joinedArea = (cells: number[], adj: number[][]) => {
  const inside = new Set(cells);
  const seen = new Set(cells.slice(0, 1));
  for (const cell of seen) for (const to of adj[cell]!) if (inside.has(to)) seen.add(to);
  return seen.size === cells.length;
};

/**
 * Random clues rarely leave one answer. So change one thing at a time and keep the change when
 * deduction then settles at least as many cells, until it settles them all.
 */
function climb(game: Game, start: Puzzle, level: Level, rounds: number, change: (p: Puzzle, unsettled: number[]) => Puzzle | null): Puzzle | null {
  const open = (p: Puzzle) => {
    const { ok, d } = solve(game.model(p), 0);
    if (!ok) throw new Error(`${game.id}: the answer breaks its own rules`);
    return d.flatMap((mask, cell) => ((mask & (mask - 1)) !== 0 ? [cell] : []));
  };
  let p = start;
  let loose = open(p);
  let tried = Number.POSITIVE_INFINITY;
  for (let round = 0; round < rounds && loose.length > 0; round += 1) {
    // Trying suppositions is slow, so only on a board that got closer than any before.
    if (level === 2 && loose.length < Math.min(24, tried)) {
      if (effort(game, p, MAX_PROBES) !== null) return p;
      tried = loose.length;
    }
    const next = change(p, loose);
    if (!next) continue;
    const now = open(next);
    if (now.length > loose.length + (random() < 0.04 ? 3 : 0)) continue;
    p = next;
    loose = now;
  }
  return loose.length === 0 ? p : null;
}
/** Moves one unpainted border cell into the next area. */
function moveBorder(p: Puzzle, loose: number[]): Puzzle | null {
  const adj = near4(p.w, p.h);
  // Mostly where the trouble is: an unsettled cell or one beside it.
  const near = pick(loose);
  const cell = random() < 0.2 ? below(p.w * p.h) : random() < 0.5 ? near : pick(adj[near]!);
  const mine = p.r![cell]!;
  const to = pick(adj[cell]!.map((to) => p.r![to]!));
  if (p.s[cell] === "1" || to === mine) return null;
  const rest = [...p.r!].flatMap((letter, at) => (letter === mine && at !== cell ? [at] : []));
  return joinedArea(rest, adj) ? { ...p, r: put(p.r!, cell, to) } : null;
}
const put = (line: string, at: number, char: string) => `${line.slice(0, at)}${char}${line.slice(at + 1)}`;

/** Cells painted at random but in blobs, so pictures look like something. */
function blobs(w: number, h: number, share: number): number[] {
  const around = near8(w, h);
  let noise = range(0, w * h - 1).map(() => random());
  for (let pass = 0; pass < 1; pass += 1) noise = noise.map((value, cell) => (value * 2 + around[cell]!.reduce((sum, to) => sum + noise[to]!, 0) / around[cell]!.length) / 3);
  const cut = [...noise].sort((a, b) => b - a)[Math.floor(w * h * share)]!;
  return noise.map((value) => (value > cut ? 1 : 0));
}

type Maker = (game: Game, level: Level) => Puzzle | null;
const size = (level: Level, a: number, b: number, c: number) => [a, b, c][level]!;
/** Boards whose clues are all shown: keep the ones that solve. */
const keepIf = (game: Game, p: Puzzle, level: Level): Puzzle | null => (effort(game, p, level === 2 ? MAX_PROBES : 0) === null ? null : p);

const MAKERS: Record<string, Maker> = {
  nanpure(game, level) {
    const n = size(level, 6, 9, 9);
    const s = latin(n, boxes(n));
    return !s ? null : strip(game, { w: n, h: n, s: text(s), g: ones(n * n) }, ["g"], level, size(level, 13, 32, 0));
  },
  ibitsu(game, level) {
    const n = size(level, 5, 6, 7);
    const r = evenAreas(n);
    const s = r && latin(n, r);
    return s ? strip(game, { w: n, h: n, s: text(s), r, g: ones(n * n) }, ["g"], level, size(level, 8, 0, 0)) : null;
  },
  wakutashi(game, level) {
    const s = latin(6, boxes(6))!;
    const r = areas(6, 6, () => 2 + below(size(level, 2, 3, 3)));
    if (!r || regionsOf(r).some((cells) => cells.length < size(level, 1, 2, 2) || new Set(cells.map((cell) => s[cell])).size < cells.length)) return null;
    return keepIf(game, { w: 6, h: 6, s: text(s), r }, level);
  },
  futougou(game, level) {
    const n = size(level, 4, 5, 6);
    const s = latin(n)!;
    return strip(game, { w: n, h: n, s: text(s), g: ones(n * n), c: ones(2 * n * (n - 1)) }, ["g", "c"], level, size(level, 10, 0, 0));
  },
  biru(game, level) {
    const n = size(level, 4, 5, 6);
    const s = latin(n)!;
    return strip(game, { w: n, h: n, s: text(s), g: ones(n * n), c: ones(4 * n) }, ["g", "c"], level, size(level, 12, 0, 0));
  },
  keisan(game, level) {
    const n = size(level, 4, 5, 6);
    const s = latin(n)!;
    const r = areas(n, n, () => 2 + below(size(level, 2, 2, 3)));
    if (!r) return null;
    const cells = regionsOf(r);
    if (cells.filter((area) => area.length === 1).length > 2) return null;
    const ops = cells.map((area) => {
      if (area.length === 1) return "n";
      const [a, b] = area.map((cell) => s[cell]!) as [number, number];
      if (area.length > 2) return random() < 0.5 ? "a" : "m";
      if (Math.max(a, b) % Math.min(a, b) === 0 && random() < 0.7) return "d";
      return pick(["a", "s", "s", "m"]);
    });
    return keepIf(game, { w: n, h: n, s: text(s), r, b: ops.join("") }, level);
  },
  maru(game, level) {
    const n = size(level, 4, 5, 6);
    return strip(game, { w: n, h: n, s: text(latin(n)!), g: ones(n * n) }, ["g"], level, size(level, 3, 0, 0));
  },
  tashizan(game, level) {
    const n = size(level, 5, 6, 8);
    const b = new Array<string>(n * n).fill(".");
    for (let at = 0; at < n; at += 1) b[at] = b[at * n] = "#";
    // Black cells come in pairs that mirror each other, as in printed ones.
    const inner = range(0, n * n - 1).filter((cell) => cell % n && cell >= n);
    for (const cell of shuffle(inner).slice(0, size(level, 2, 4, 10))) {
      b[cell] = "#";
      b[(n - Math.floor(cell / n)) * n + (n - (cell % n))] = "#";
    }
    const p: Puzzle = { w: n, h: n, s: "", b: b.join("") };
    const lines = runs(p);
    const white = inner.filter((cell) => b[cell] === ".");
    if (lines.some(({ cells }) => cells.length < 2 || cells.length > size(level, 4, 5, 6)) || !joinedArea(white, near4(n, n)) || white.length < size(level, 11, 16, 28)) return null;
    // Low or high digits leave fewer ways to reach a sum.
    const wish = new Map(lines.map(({ cells }) => [cells, random() < 0.5]));
    const s = fill(lines.map(({ cells }) => different(cells, "")), b.map((char, cell) => {
      if (char === "#") return 1;
      const low = lines.some(({ cells }) => cells.includes(cell) && wish.get(cells));
      const high = lines.some(({ cells }) => cells.includes(cell) && !wish.get(cells));
      return low && high ? all(9) : low ? 0b111110 : 0b1111100000;
    }));
    if (!s) return null;
    const board = { ...p, s: text(s) };
    return climb(game, board, level, 600, (from) => {
      const cell = pick(white);
      const taken = new Set(lines.filter(({ cells }) => cells.includes(cell)).flatMap(({ cells }) => cells.map((at) => from.s[at])));
      const free = range(1, 9).map(String).filter((digit) => !taken.has(digit));
      return free.length ? { ...from, s: put(from.s, cell, pick(free)) } : null;
    });
  },
  otonari: (game, level) => areaNumbers(game, level, size(level, 5, 6, 7)),
  hibiku: (game, level) => areaNumbers(game, level, size(level, 5, 6, 7)),
  abc(game, level) {
    const n = size(level, 4, 5, 6);
    const empty = new Array<number>(n * n).fill(15);
    const lines = [...rowsOf(n, n), ...rowsOf(n, n).map((_, x) => range(0, n - 1).map((y) => y * n + x))];
    const s = fill(lines.flatMap((cells) => [1, 2, 3].map((value) => count(cells, "", 1, 1, 1 << value))), empty);
    if (!s) return null;
    const p = strip(game, { w: n, h: n, s: text(s), g: ones(n * n), c: ones(4 * n) }, ["g", "c"], level, size(level, 9, 0, 0));
    return p && [...p.g!].filter((char) => char === "1").length <= n - 1 ? p : null;
  },
  michi(game, level) {
    const [w, h] = [5, size(level, 4, 5, 6)];
    return strip(game, { w, h, s: text(wander(w, h)), g: ones(w * h) }, ["g"], level, size(level, 8, 6, 0));
  },
  jirai(game, level) {
    const [w, h] = [size(level, 7, 8, 9), size(level, 7, 9, 11)];
    const mines = size(level, 7, 13, 22);
    const start = below(w * h);
    const clear = new Set([start, ...near8(w, h)[start]!]);
    const spots = new Set(shuffle(range(0, w * h - 1).filter((cell) => !clear.has(cell))).slice(0, mines));
    const p: Puzzle = { w, h, s: text(range(0, w * h - 1).map((cell) => spots.has(cell))), o: [start] };
    if (openFrom(p, start).length > w * h * 0.45) return null;
    return keepIf(game, p, level);
  },
  usotsuki(game, level) {
    const [w, h] = [size(level, 5, 6, 7), size(level, 5, 6, 7)];
    const spots = new Set(shuffle(range(0, w * h - 1)).slice(0, size(level, 6, 10, 14)));
    const s = range(0, w * h - 1).map((cell) => (spots.has(cell) ? 1 : 0));
    const near = near8(w, h);
    const b = s.map((_, cell) => {
      const real = near[cell]!.filter((to) => s[to] === 1).length;
      return real === 0 || (real < 8 && random() < 0.5) ? real + 1 : real - 1;
    });
    const safe = shuffle(s.flatMap((mine, cell) => (mine ? [] : [cell])));
    const most = size(level, 7, 9, 12);
    for (let opened = 3; opened <= most; opened += 1) {
      const p = { w, h, s: text(s), b: text(b), o: safe.slice(0, opened).sort((x, y) => x - y) };
      if (effort(game, p, level === 2 ? MAX_PROBES : 0) !== null) return p;
    }
    return null;
  },
  mozaiku(game, level) {
    const n = size(level, 6, 8, 10);
    return strip(game, { w: n, h: n, s: text(blobs(n, n, 0.52)), c: ones(n * n) }, ["c"], level, size(level, 18, 26, 0));
  },
  tento(game, level) {
    const n = size(level, 6, 7, 8);
    const adj = near4(n, n);
    const s = new Array<number>(n * n).fill(0);
    const b = new Array<number>(n * n).fill(0);
    let tents = 0;
    for (const cell of shuffle(range(0, n * n - 1))) {
      if (tents >= Math.floor((n * n) / 5)) break;
      if (b[cell] || near8(n, n)[cell]!.some((to) => s[to])) continue;
      const tree = shuffle(adj[cell]!.filter((to) => !b[to] && !s[to]))[0];
      if (tree === undefined) continue;
      s[cell] = 1;
      b[tree] = 1;
      tents += 1;
    }
    if (tents < n) return null;
    return keepIf(game, { w: n, h: n, s: text(s), b: text(b) }, level);
  },
  hoshi(game, level) {
    const n = size(level, 8, 9, 10);
    const lines = [...rowsOf(n, n), ...rowsOf(n, n).map((_, x) => range(0, n - 1).map((y) => y * n + x))];
    const near = near8(n, n);
    const s = fill([...lines.map((cells) => count(cells, "", 2)), ...near.flatMap((list, a) => list.filter((to) => to > a).map((to) => pair(a, to, "", (x, y) => !(x && y))))], new Array<number>(n * n).fill(3));
    if (!s) return null;
    const r = pairedAreas(n, n, s.flatMap((value, cell) => (value ? [cell] : [])));
    return !r ? null : climb(game, { w: n, h: n, s: text(s), r }, level, 5000, moveBorder);
  },
  fune(game, level) {
    const n = size(level, 6, 7, 8);
    const ships = [[3, 2, 2, 1, 1, 1], [4, 3, 2, 2, 1, 1], [4, 3, 3, 2, 2, 1, 1, 1]][level]!;
    const s = new Array<number>(n * n).fill(0);
    for (const length of ships) {
      const places = range(0, n * n - 1).flatMap((cell) =>
        [1, n].flatMap((step) => {
          if (step === 1 ? (cell % n) + length > n : Math.floor(cell / n) + length > n) return [];
          const run = range(0, length - 1).map((at) => cell + at * step);
          return run.some((at) => s[at] || near8(n, n)[at]!.some((to) => s[to])) ? [] : [run];
        }),
      );
      if (places.length === 0) return null;
      for (const cell of pick(places)) s[cell] = 1;
    }
    return strip(game, { w: n, h: n, s: text(s), g: ones(n * n) }, ["g"], level, size(level, 4, 2, 0));
  },
  akari(game, level) {
    const n = size(level, 6, 7, 9);
    const b = new Array<string>(n * n).fill(".");
    for (const cell of shuffle(range(0, n * n - 1)).slice(0, Math.floor(n * n * 0.12))) b[cell] = b[n * n - 1 - cell] = "#";
    const s = new Array<number>(n * n).fill(0);
    const lit = new Set<number>();
    const p: Puzzle = { w: n, h: n, s: "", b: b.join("") };
    for (const cell of shuffle(range(0, n * n - 1))) {
      if (b[cell] === "#" || lit.has(cell)) continue;
      s[cell] = 1;
      lit.add(cell);
      for (const con of game.model({ ...p, s: text(s), c: ones(n * n) }).cons) if (con.v.length === 2 && con.sweep && !con.clue && con.v.includes(cell)) for (const to of con.v) lit.add(to);
    }
    const adj = near4(n, n);
    const c = b.map((char, cell) => (char === "#" && adj[cell]!.some((to) => b[to] === ".") ? 1 : 0));
    return strip(game, { ...p, s: text(s), c: text(c) }, ["c"], level, size(level, 6, 0, 0));
  },
  jishaku(game, level) {
    const [w, h] = [size(level, 4, 6, 6), size(level, 5, 5, 7)];
    const r = areas(w, h, () => 2, 2);
    if (!r) return null;
    const s = new Array<number>(w * h).fill(0);
    const adj = near4(w, h);
    for (const [a, z] of shuffle(regionsOf(r)) as [number, number][]) {
      if (random() < 0.18) continue;
      const way = pick([1, 2]);
      for (const sign of [way, 3 - way]) {
        if (adj[a]!.some((to) => s[to] === sign) || adj[z]!.some((to) => s[to] === 3 - sign)) continue;
        s[a] = sign;
        s[z] = 3 - sign;
        break;
      }
    }
    return keepIf(game, { w, h, s: text(s), r }, level);
  },
  shirokuro(game, level) {
    const n = size(level, 6, 8, 10);
    const s = fill(game.model({ w: n, h: n, s: "0".repeat(n * n) }).cons, new Array<number>(n * n).fill(3));
    return !s ? null : strip(game, { w: n, h: n, s: text(s), g: ones(n * n) }, ["g"], level, size(level, 12, 18, 0));
  },
  suisou(game, level) {
    const n = size(level, 5, 6, 8);
    const r = areas(n, n, () => 3 + below(size(level, 3, 5, 7)), 2);
    if (!r) return null;
    const s = new Array<number>(n * n).fill(0);
    for (const cells of regionsOf(r)) {
      const levels = [...new Set(cells.map((cell) => Math.floor(cell / n)))];
      const from = pick([...levels, levels.at(-1)! + 1]);
      for (const cell of cells) if (Math.floor(cell / n) >= from) s[cell] = 1;
    }
    // Nearly dry boards fill themselves in through their zeros.
    if (s.filter(Boolean).length < n * n * 0.3) return null;
    return keepIf(game, { w: n, h: n, s: text(s), r }, level);
  },
  futago(game, level) {
    const n = size(level, 6, 6, 7);
    const adj = near4(n, n);
    const s = new Array<number>(n * n).fill(0);
    for (const [a, z] of shuffle(sides(n, n))) if (![a, z, ...adj[a]!, ...adj[z]!].some((cell) => s[cell])) s[a] = s[z] = 1;
    const r = pairedAreas(n, n, s.flatMap((value, cell) => (value ? [cell] : [])));
    return !r ? null : climb(game, { w: n, h: n, s: text(s), r }, level, 700, moveBorder);
  },
  kaburi(game, level) {
    const n = size(level, 5, 6, 8);
    const s = darkCells(n, n, 0.3);
    const b = latin(n)!;
    const dark = s.flatMap((value, cell) => (value ? [cell] : []));
    const other = (cell: number) => {
      const line = range(0, n * n - 1).filter((to) => !s[to] && (to % n === cell % n || Math.floor(to / n) === Math.floor(cell / n)));
      return b[pick(line)]!;
    };
    const start = b.map((value, cell) => (s[cell] ? other(cell) : value));
    return climb(game, { w: n, h: n, s: text(s), b: text(start) }, level, 300, (from) => {
      const cell = pick(dark);
      return { ...from, b: put(from.b!, cell, String(other(cell))) };
    });
  },
  heya(game, level) {
    const n = size(level, 6, 7, 8);
    const rooms = tiles(n, n, size(level, 6, 8, 9), 3 + (level > 0 ? 1 : 0));
    if (!rooms) return null;
    const p: Puzzle = { w: n, h: n, s: "0".repeat(n * n), r: letters(rooms), c: "0".repeat(Math.max(...rooms) + 1) };
    const s = fill(game.model(p).cons, new Array<number>(n * n).fill(3));
    return s && strip(game, { ...p, s: text(s), c: ones(p.c!.length) }, ["c"], level, size(level, 7, 0, 0));
  },
  shima(game, level) {
    const n = size(level, 5, 6, 7);
    const adj = near4(n, n);
    const s = new Array<number>(n * n).fill(0);
    s[below(n * n)] = 1;
    // Let the sea spread one cell at a time, never making a 2×2 block, until it can't.
    for (;;) {
      const next = range(0, n * n - 1).filter((cell) => {
        if (s[cell] || !adj[cell]!.some((to) => s[to])) return false;
        const x = cell % n;
        const y = Math.floor(cell / n);
        return ![[-1, -1], [-1, 0], [0, -1], [0, 0]].some(([dx, dy]) => {
          const left = x + dx!;
          const top = y + dy!;
          if (left < 0 || top < 0 || left + 1 >= n || top + 1 >= n) return false;
          return [0, 1, n, n + 1].every((step) => top * n + left + step === cell || s[top * n + left + step]);
        });
      });
      if (next.length === 0 || (s.filter(Boolean).length > n * n * 0.55 && random() < 0.08)) break;
      s[pick(next)] = 1;
    }
    const c = new Array<number>(n * n).fill(0);
    const seen = new Set<number>();
    for (const [cell, value] of s.entries()) {
      if (value || seen.has(cell)) continue;
      const land = new Set([cell]);
      for (const at of land) for (const to of adj[at]!) if (!s[to]) land.add(to);
      for (const at of land) seen.add(at);
      if (land.size > size(level, 6, 7, 9)) return null;
      c[pick([...land])] = land.size;
    }
    return keepIf(game, { w: n, h: n, s: text(s), c: text(c) }, level);
  },
  wakka(game, level) {
    const n = size(level, 5, 6, 8);
    const adj = near4(n, n);
    const around = near8(n + 2, n + 2);
    const s = new Array<number>(n * n).fill(0);
    s[below(n * n)] = 1;
    for (let grown = 1; grown < n * n * (0.45 + random() * 0.15); ) {
      const edge = shuffle(s.flatMap((value, cell) => (!value && adj[cell]!.some((to) => s[to]) ? [cell] : [])));
      const next = edge.find((cell) => {
        // Around the cell, the inside must be one stretch: no holes, no corners touching.
        const at = (Math.floor(cell / n) + 1) * (n + 2) + (cell % n) + 1;
        const [a, b, c, d, e, f, g, h] = around[at]!;
        const ring = [a, b, c, e, h, g, f, d].map((to) => {
          const x = (to! % (n + 2)) - 1;
          const y = Math.floor(to! / (n + 2)) - 1;
          return x >= 0 && y >= 0 && x < n && y < n ? s[y * n + x]! : 0;
        });
        return ring.filter((value, index) => value !== ring[(index + 1) % 8]).length === 2 && (adj[cell]!.filter((to) => s[to]).length < 3 || random() < 0.2);
      });
      if (next === undefined) break;
      s[next] = 1;
      grown += 1;
    }
    return strip(game, { w: n, h: n, s: text(s), c: ones(n * n) }, ["c"], level, size(level, 15, 18, 0));
  },
  hashi(game, level) {
    const n = size(level, 6, 7, 9);
    const goal = size(level, 8, 12, 20);
    const islands = new Map<number, number>([[below(n * n), 0]]);
    const taken = new Set(islands.keys());
    const lines: [number, number, number][] = [];
    for (let tries = 0; tries < 400 && islands.size < goal; tries += 1) {
      const from = pick([...islands.keys()]);
      const [dx, dy] = pick([[1, 0], [-1, 0], [0, 1], [0, -1]] as const);
      const length = 2 + below(n - 3);
      const path = range(1, length).map((far) => [(from % n) + dx * far, Math.floor(from / n) + dy * far] as const);
      if (path.some(([x, y]) => x < 0 || y < 0 || x >= n || y >= n || taken.has(y * n + x))) continue;
      const cells = path.map(([x, y]) => y * n + x);
      const to = cells.at(-1)!;
      if (near4(n, n)[to]!.some((cell) => islands.has(cell))) continue;
      islands.set(to, 0);
      for (const cell of cells) taken.add(cell);
      lines.push([from, to, 1 + below(2)]);
    }
    if (islands.size < goal) return null;
    const o = [...islands.keys()].sort((a, b) => a - b);
    const p: Puzzle = { w: n, h: n, s: "", o };
    const { ends, crossing } = bridges(p);
    const s = ends.map(([a, z]) => lines.find(([from, to]) => (from === o[a] && to === o[z]) || (from === o[z] && to === o[a]))?.[2] ?? 0);
    // A few extra bridges close rings, so the board isn't a plain tree.
    for (const line of shuffle(range(0, ends.length - 1)).slice(0, 3)) if (!s[line] && !crossing.some((two) => two.includes(line) && two.some((other) => s[other]))) s[line] = 1 + below(2);
    return keepIf(game, { ...p, s: text(s) }, level);
  },
  shikaku(game, level) {
    const n = size(level, 6, 8, 10);
    const owner = tiles(n, n, size(level, 6, 9, 12), size(level, 4, 5, 6));
    if (!owner) return null;
    const many = Math.max(...owner) + 1;
    if (many > 30) return null;
    const o = range(0, many - 1).map((id) => pick(owner.flatMap((value, cell) => (value === id ? [cell] : []))));
    return keepIf(game, { w: n, h: n, s: text(owner), o }, level);
  },
};

function areaNumbers(game: Game, level: Level, n: number): Puzzle | null {
  const r = areas(n, n, () => pick([3, 4, 5, 5]));
  if (!r || regionsOf(r).filter((cells) => cells.length === 1).length > 2) return null;
  const empty = game.model({ w: n, h: n, s: "1".repeat(n * n), r });
  const s = fill(empty.cons, empty.d);
  return !s ? null : strip(game, { w: n, h: n, s: text(s), r, g: ones(n * n) }, ["g"], level, size(level, 8, 7, 0));
}

/** A random path through every cell, numbered in order: start with a snake and keep re-tying its ends. */
function wander(w: number, h: number): number[] {
  let path = rowsOf(w, h).flatMap((row, y) => (y % 2 ? row.toReversed() : row));
  const adj = near4(w, h);
  for (let step = 0; step < 400; step += 1) {
    if (random() < 0.5) path = path.toReversed();
    const to = pick(adj[path[0]!]!);
    const at = path.indexOf(to);
    if (at > 1) path = [...path.slice(0, at).toReversed(), ...path.slice(at)];
  }
  const out = new Array<number>(w * h).fill(0);
  for (const [index, cell] of path.entries()) out[cell] = index + 1;
  return out;
}

/** Painted cells that never touch and never cut the white ones apart. */
function darkCells(w: number, h: number, share: number): number[] {
  const adj = near4(w, h);
  const s = new Array<number>(w * h).fill(0);
  for (const cell of shuffle(range(0, w * h - 1))) {
    if (s.filter(Boolean).length >= w * h * share) break;
    if (adj[cell]!.some((to) => s[to])) continue;
    s[cell] = 1;
    if (!joinedArea(s.flatMap((value, at) => (value ? [] : [at])), adj)) s[cell] = 0;
  }
  return s;
}

/** Pictures come from line icons; keep the ones that line logic alone can draw. */
async function drawings(game: Game): Promise<Puzzle[]> {
  const out: Puzzle[] = [];
  const names = new Set<string>();
  for (const [level, n] of [10, 12, 15].entries()) {
    const found: Puzzle[] = [];
    for (const { name, s } of shuffle(await pictures(n))) {
      if (found.length === PER_LEVEL) break;
      if (names.has(name)) continue;
      const p = { w: n, h: n, s: text(s), t: name };
      if (rowsOf(n, n).some((cells) => blocksOf(cells.map((cell) => s[cell]!)).length > 5)) continue;
      if (effort(game, p, level === 2 ? MAX_PROBES : 0) === null) continue;
      names.add(name);
      found.push(p);
    }
    if (found.length < PER_LEVEL) throw new Error(`oekaki ${n}: only ${found.length}`);
    out.push(...found);
  }
  return out;
}

const wanted = process.argv.slice(2);
for (const id of wanted.length ? wanted : GAMES.map((game) => game.id)) {
  const game = gameById(id)!;
  seed = [...id].reduce((sum, char) => sum * 31 + char.charCodeAt(0), 7) | 0;
  const started = Date.now();
  let pack: Puzzle[] = [];
  const notes: string[] = [];
  if (id === "oekaki") pack = await drawings(game);
  else {
    for (const level of [0, 1, 2] as const) {
      const found: { p: Puzzle; hard: number }[] = [];
      let tries = 0;
      const since = Date.now();
      // Hard: prefer boards that need a supposition; take plain ones only when those are rare.
      while (found.length < PER_LEVEL * (level === 2 ? 2 : 1)) {
        tries += 1;
        const late = Date.now() - since;
        if (late > 120_000 && found.length >= PER_LEVEL) break;
        if (late > 600_000) throw new Error(`${id} level ${level}: only ${found.length} boards in ${tries} tries`);
        const p = MAKERS[id]!(game, level);
        if (!p) continue;
        if (process.env.VERBOSE) console.log(id, level, tries, found.length + 1);
        found.push({ p, hard: effort(game, p, MAX_PROBES)! });
      }
      found.sort((a, b) => a.hard - b.hard);
      const kept = found.slice(-PER_LEVEL);
      notes.push(`${LEVELS[level]} ${tries}回 仮定${kept.map(({ hard }) => hard).join("")}`);
      pack.push(...kept.map(({ p }) => p));
    }
  }
  // A board can't start with everything given; "0…0" clue strings are dropped to save bytes.
  for (const p of pack) if (p.g && !flags(p.g, p.g.length).includes(true)) delete p.g;
  writeFileSync(new URL(`../../src/ura/packs/${id}.json`, import.meta.url), `[\n${pack.map((p) => JSON.stringify(p)).join(",\n")}\n]\n`);
  console.log(`${id} ${((Date.now() - started) / 1000).toFixed(1)}s ${notes.join(" / ")}`);
}
