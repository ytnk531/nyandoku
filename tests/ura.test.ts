import { existsSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { effort, MAX_PROBES } from "../scripts/ura/effort.ts";
import { near4, type Puzzle, range, solutionOf } from "../src/ura/base.ts";
import { type Con, solve } from "../src/ura/engine.ts";
import { GAMES, LEVELS, PER_LEVEL } from "../src/ura/games.ts";
import { edgesOf } from "../src/ura/lines.ts";
import { bands, connected, different, fleet, islands, joined, noRepeats, oneLoop, rectangle, twoIn } from "../src/ura/rules.ts";
import { isSolved, startState } from "../src/ura/state.ts";
import { doneCount, dropBoard, keepBoard, loadBoard, markDone, parseShelf, readShelf, URA_KEY } from "../src/ura/store.ts";

const pack = (id: string) => JSON.parse(readFileSync(new URL(`../src/ura/packs/${id}.json`, import.meta.url), "utf8")) as Puzzle[];

describe("ねこの裏口の問題", () => {
  it("30種類ある", () => {
    expect(GAMES).toHaveLength(30);
    expect(new Set(GAMES.map((game) => game.id)).size).toBe(30);
    expect(new Set(GAMES.map((game) => game.name)).size).toBe(30);
    for (const game of GAMES) expect(existsSync(new URL(`../src/ura/packs/${game.id}.json`, import.meta.url)), game.id).toBe(true);
  });

  it.each(GAMES.map((game) => [game.name, game] as const))("%s: 30問とも答えが1つで、推測なしで解ける", (_, game) => {
    const boards = pack(game.id);
    expect(boards).toHaveLength(LEVELS.length * PER_LEVEL);
    expect(new Set(boards.map((p) => JSON.stringify(p))).size).toBe(boards.length);
    for (const [at, p] of boards.entries()) {
      const label = `${game.id} ${at + 1}`;
      const solution = solutionOf(game, p);
      // Easy and normal boards never need a "suppose this" step.
      expect(effort(game, p, at < PER_LEVEL * 2 ? 0 : MAX_PROBES), label).not.toBeNull();
      if (game.kind !== "mine") expect(solve(game.model(p), MAX_PROBES).d.slice(0, solution.length).map((mask) => 31 - Math.clz32(mask)), label).toEqual(solution);
      expect(isSolved(game, solution, startState(game, p)), `${label} starts unsolved`).toBe(false);
      expect(isSolved(game, solution, solution), label).toBe(true);
    }
  });
});

/**
 * One answer is proven by striking out values, so a rule that strikes a possible value would
 * "prove" a board with two answers. Here every hand-written rule is compared with plain
 * enumeration, against a separate definition of what is allowed.
 */
let seed = 7;
const random = () => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
};
function expectSound(con: Con, cells: number, values: number, allowed: (all: number[]) => boolean, rounds = 60, fixed: Record<number, number> = {}) {
  const every: number[][] = [];
  const walk = (all: number[]) => {
    if (all.length === cells) {
      if (allowed(all)) every.push(all);
      return;
    }
    for (let value = 0; value < values; value += 1) walk([...all, value]);
  };
  walk([]);
  expect(every.length).toBeGreaterThan(0);
  for (let round = 0; round < rounds; round += 1) {
    // Half the time start around a real answer, so there is something to lose.
    const real = every[Math.floor(random() * every.length)]!;
    const d = range(0, cells - 1).map((cell) => (cell in fixed ? 1 << fixed[cell]! : random() < 0.45 ? 1 << (round % 2 ? real[cell]! : Math.floor(random() * values)) : 2 ** values - 1));
    const fits = every.filter((all) => all.every((value, cell) => d[cell]! & (1 << value)));
    const after = [...d];
    const ok = con.f(after);
    if (!ok) {
      expect(fits, `${con.why} says impossible: ${d.join()}`).toEqual([]);
      continue;
    }
    for (const all of fits) expect(all.every((value, cell) => after[cell]! & (1 << value)), `${con.why} lost ${all.join("")} from ${d.join()}`).toBe(true);
  }
  // A finished board passes only when it is allowed.
  for (let round = 0; round < rounds * 4; round += 1) {
    const all = round % 2 ? every[Math.floor(random() * every.length)]! : range(0, cells - 1).map((cell) => fixed[cell] ?? Math.floor(random() * values));
    const d = all.map((value) => 1 << value);
    expect(con.f(d) && d.every((mask, cell) => mask === 1 << all[cell]!), `${con.why} on ${all.join("")}`).toBe(allowed(all));
  }
}
const groups = (cells: number[], adj: number[][]) => {
  const left = new Set(cells);
  const out: number[][] = [];
  while (left.size) {
    const group = [[...left][0]!];
    left.delete(group[0]!);
    for (const cell of group) for (const to of adj[cell]!) if (left.delete(to)) group.push(to);
    out.push(group);
  }
  return out;
};
const where = (all: number[], value: number) => all.flatMap((now, cell) => (now === value ? [cell] : []));

describe("ねこの裏口の決まりは、ありうる答えを消さない", () => {
  const adj = near4(3, 3);
  const nine = range(0, 8);
  it("つながり", () => {
    expectSound(connected(nine, adj, "connected", 2), 9, 2, (all) => groups(where(all, 1), adj).length <= 1, 300);
  });
  it("島の広さ", () => {
    for (const clue of [[2, 0, 0, 0, 0, 3, 0, 0, 0], [0, 0, 1, 0, 0, 0, 4, 0, 0], [0, 3, 0, 0, 0, 0, 0, 2, 0]]) {
      expectSound(islands(clue, adj, "islands"), 9, 2, (all) => groups(where(all, 0), adj).every((land) => {
        const numbers = land.filter((cell) => clue[cell]);
        return numbers.length === 1 && clue[numbers[0]!] === land.length;
      }) && clue.every((size, cell) => !size || all[cell] === 0), 300, Object.fromEntries(where(clue.map((size) => (size ? 1 : 0)), 1).map((cell) => [cell, 0])));
    }
  });
  it("船団", () => {
    const [w, h] = [4, 3];
    const near = near4(w, h);
    for (const ships of [[2, 1], [3, 1], [2, 2], [1, 1]]) {
      const straight = (all: number[]) => {
        const found = groups(where(all, 1), near);
        const line = (cells: number[]) => new Set(cells.map((cell) => cell % w)).size === 1 || new Set(cells.map((cell) => Math.floor(cell / w))).size === 1;
        return found.every(line) && found.map((cells) => cells.length).sort((a, b) => b - a).join() === ships.join();
      };
      // Contact (bent ships) is ruled out by other rules, so only straight boards are compared.
      const con = fleet(w, h, ships, "fleet");
      for (let code = 0; code < 2 ** 12; code += 1) {
        const all = range(0, 11).map((cell) => (code >> cell) & 1);
        if (!straight(all)) continue;
        for (let round = 0; round < 6; round += 1) {
          const d = all.map((value) => (random() < 0.4 ? 1 << value : 3));
          expect(con.f(d), all.join("")).toBe(true);
          expect(all.every((value, cell) => d[cell]! & (1 << value)), all.join("")).toBe(true);
        }
      }
    }
  });
  it("ひとつの輪", () => {
    const ends = edgesOf(2, 2);
    const at = range(0, 8).map((point) => ends.flatMap((pair, edge) => (pair.includes(point) ? [edge] : [])));
    const loops = range(1, 2 ** 12 - 1).map((code) => range(0, 11).map((edge) => (code >> edge) & 1)).filter((all) => {
      if (!at.every((edges) => [0, 2].includes(edges.filter((edge) => all[edge]).length))) return false;
      const touch = ends.map((a) => ends.flatMap((b, edge) => (b !== a && b.some((point) => a.includes(point)) ? [edge] : [])));
      return groups(where(all, 1), touch).length === 1;
    });
    expect(loops.length).toBe(13);
    const con = oneLoop(9, ends, "loop");
    for (const all of loops) for (let round = 0; round < 60; round += 1) {
      const d = all.map((value) => (random() < 0.5 ? 1 << value : 3));
      expect(con.f(d)).toBe(true);
      expect(all.every((value, edge) => d[edge]! & (1 << value)), all.join("")).toBe(true);
    }
  });
  it("橋のつながり", () => {
    const ends: [number, number][] = [[0, 1], [1, 2], [2, 0], [2, 3], [3, 4], [4, 5], [5, 3]];
    const near = range(0, 5).map((point) => ends.flatMap(([a, b]) => (a === point ? [b] : b === point ? [a] : [])));
    expectSound(joined(6, ends, "joined"), 7, 3, (all) => groups(range(0, 5), near.map((list, a) => list.filter((b) => all.some((value, line) => value && ends[line]!.includes(a) && ends[line]!.includes(b))))).length === 1, 200);
  });
  it("四角", () => {
    const con = rectangle(3, 3, 1, 4, 2, [0], "rectangle");
    const isBox = (cells: number[]) => cells.length === 2 && cells.includes(4) && !cells.includes(0) && (cells[1]! - cells[0]! === 3 || cells[1]! - cells[0]! === 1);
    // Cells out of its reach never hold it (the model's starting values see to that).
    expectSound(con, 9, 2, (all) => isBox(where(all, 1)), 200, { 0: 0, 2: 0, 6: 0, 8: 0 });
  });
  it("2つずつ・行と太枠の重なり", () => {
    const apart = (a: number, b: number) => Math.abs((a % 4) - (b % 4)) > 1 || Math.abs(Math.floor(a / 4) - Math.floor(b / 4)) > 1;
    const near = range(0, 7).map((cell) => range(0, 7).filter((to) => to !== cell && !apart(cell, to)));
    const area = [0, 1, 2, 3];
    const con = twoIn(area, "two", (a, b) => apart(a, b), (a, b) => [...near[a]!, ...near[b]!]);
    expectSound(con, 8, 2, (all) => {
      const mine = area.filter((cell) => all[cell]);
      return mine.length === 2 && apart(mine[0]!, mine[1]!) && !mine.some((cell) => near[cell]!.some((to) => all[to]));
    }, 300);
    const lines = [[0, 1, 2, 3], [4, 5, 6, 7], [8, 9, 10, 11]];
    const areas = [[0, 1, 2, 4], [3, 7, 6, 5], [8, 9, 10, 11]];
    const two = (sets: number[][]) => (all: number[]) => sets.every((cells) => cells.filter((cell) => all[cell]).length === 2);
    const good = (all: number[]) => two(lines)(all) && two(areas)(all);
    const both = bands(lines, areas, "bands");
    for (let code = 0; code < 2 ** 12; code += 1) {
      const all = range(0, 11).map((cell) => (code >> cell) & 1);
      if (!good(all)) continue;
      for (let round = 0; round < 8; round += 1) {
        const d = all.map((value) => (random() < 0.4 ? 1 << value : 3));
        expect(both.f(d)).toBe(true);
        expect(all.every((value, cell) => d[cell]! & (1 << value)), all.join("")).toBe(true);
      }
    }
  });
  it("同じ数字", () => {
    const con = different([0, 1, 2, 3], "different", 0b1111);
    expectSound(con, 4, 4, (all) => new Set(all).size === 4, 300);
    const numbers = [1, 2, 1, 3, 3];
    expectSound(noRepeats([0, 1, 2, 3, 4], numbers, "repeats"), 5, 2, (all) => {
      const kept = numbers.filter((_, cell) => all[cell] === 0);
      return new Set(kept).size === kept.length && all.every((value, cell) => !value || !all[cell + 1]);
    }, 300);
  });
});

describe("ねこの裏口の記録", () => {
  afterEach(() => vi.unstubAllGlobals());
  const stub = (start: Record<string, string> = {}) => {
    const data = new Map(Object.entries(start));
    vi.stubGlobal("localStorage", { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value) });
    return data;
  };

  it("書くたびに最新を読み直すので、別のタブの記録を消さない", () => {
    const data = stub({ "nyandoku-save-v3": "main" });
    markDone("maru", 2);
    // Another tab writes in between.
    const other = parseShelf(data.get(URA_KEY)!);
    other.done.tento = "1";
    data.set(URA_KEY, JSON.stringify(other));
    markDone("maru", 0);
    markDone("maru", 0);
    expect(readShelf().done).toEqual({ maru: "101", tento: "1" });
    expect(doneCount(readShelf(), "maru")).toBe(2);
    expect(data.get("nyandoku-save-v3")).toBe("main");
  });

  it("壊れた記録でも開け、とちゅうの盤は60枚までに抑える", () => {
    const data = stub({ [URA_KEY]: "{broken" });
    expect(readShelf()).toEqual({ done: {}, boards: {} });
    for (let at = 0; at < 70; at += 1) {
      vi.setSystemTime(1_000 + at);
      keepBoard("maru", at, [1, -1, 0], [0, 6, 0]);
    }
    vi.useRealTimers();
    expect(Object.keys(readShelf().boards)).toHaveLength(60);
    expect(loadBoard("maru", 0, 3)).toBeNull();
    expect(loadBoard("maru", 69, 3)).toEqual({ state: [1, -1, 0], notes: [0, 6, 0] });
    // A board whose shape changed in a later version is not forced onto the new one.
    expect(loadBoard("maru", 69, 4)).toBeNull();
    dropBoard("maru", 69);
    expect(loadBoard("maru", 69, 3)).toBeNull();
    expect(data.get(URA_KEY)!.length).toBeLessThan(6000);
  });
});
