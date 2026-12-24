import { bits, popcount, tag, type Con, type Dom } from "./engine.ts";

/** Cell values of yes/no games: 0 = no (white, no mine, no line), 1 = yes. */
export const NO = 1;
export const YES = 2;
export const EITHER = 3;

/** All different. With as many values as cells, each value also has to appear. */
export function different(v: number[], why: string, values = 0): Con {
  return {
    v,
    why,
    unique: true,
    goal: true,
    f(d) {
      for (const cell of v) {
        const mask = d[cell]!;
        const size = popcount(mask);
        if (size === 0) return false;
        if (size > 4 || size >= v.length) continue;
        let inside = 0;
        for (const other of v) if ((d[other]! & ~mask) === 0) inside += 1;
        if (inside > size) return false;
        if (inside === size) for (const other of v) if ((d[other]! & ~mask) !== 0) d[other]! &= ~mask;
      }
      if (popcount(values) === v.length) {
        for (const value of bits(values)) {
          const bit = 1 << value;
          let count = 0;
          let last = -1;
          for (const cell of v) {
            if ((d[cell]! & bit) === 0) continue;
            count += 1;
            last = cell;
          }
          if (count === 0) return false;
          if (count === 1) d[last] = bit;
        }
      }
      return true;
    },
  };
}

/** Between min and max of the cells hold a value in `on`. */
export function count(v: number[], why: string, min: number, max = min, on = YES): Con {
  return {
    v,
    why,
    f(d) {
      let sure = 0;
      let open = 0;
      for (const cell of v) {
        if ((d[cell]! & ~on) === 0) sure += 1;
        else if (d[cell]! & on) open += 1;
      }
      if (sure > max || sure + open < min) return false;
      if (open === 0) return true;
      if (sure === max) {
        for (const cell of v) if (d[cell]! & ~on) d[cell]! &= ~on;
      } else if (sure + open === min) {
        for (const cell of v) if (d[cell]! & on) d[cell]! &= on;
      }
      return true;
    },
  };
}

/** Two cells whose values must satisfy `ok`. */
export function pair(a: number, b: number, why: string, ok: (x: number, y: number) => boolean): Con {
  return {
    v: [a, b],
    why,
    f(d) {
      let left = 0;
      let right = 0;
      const ys = bits(d[b]!);
      for (const x of bits(d[a]!)) {
        for (const y of ys) {
          if (!ok(x, y)) continue;
          left |= 1 << x;
          right |= 1 << y;
        }
      }
      d[a] = left;
      d[b] = right;
      return left !== 0;
    },
  };
}

/**
 * Cells read in order by a small state machine: `next` returns the state after a value (−1: not
 * allowed), `accept` says whether the final state is fine. Keeps exactly the values that some
 * allowed reading uses.
 */
export function sequence(v: number[], why: string, start: number, next: (state: number, value: number, at: number) => number, accept: (state: number) => boolean): Con {
  return {
    v,
    why,
    f(d) {
      const steps: [number, number, number][][] = [];
      let states = new Set([start]);
      for (const [at, cell] of v.entries()) {
        const moves: [number, number, number][] = [];
        const after = new Set<number>();
        const values = bits(d[cell]!);
        for (const state of states) {
          for (const value of values) {
            const to = next(state, value, at);
            if (to < 0) continue;
            moves.push([state, value, to]);
            after.add(to);
          }
        }
        if (after.size === 0) return false;
        steps.push(moves);
        states = after;
      }
      let alive = new Set([...states].filter(accept));
      if (alive.size === 0) return false;
      for (let at = v.length - 1; at >= 0; at -= 1) {
        const before = new Set<number>();
        let mask = 0;
        for (const [state, value, to] of steps[at]!) {
          if (!alive.has(to)) continue;
          before.add(state);
          mask |= 1 << value;
        }
        d[v[at]!]! &= mask;
        alive = before;
      }
      return true;
    },
  };
}

/** Different digits adding up to `sum`. The state is the set of digits used, which fixes the sum. */
export function differentSum(v: number[], why: string, sum: number): Con {
  const total = (mask: number) => bits(mask).reduce((all, value) => all + value, 0);
  const con = sequence(
    v,
    why,
    0,
    (used, value) => {
      const to = used | (1 << value);
      return used & (1 << value) || total(to) > sum ? -1 : to;
    },
    (used) => total(used) === sum,
  );
  return tag(con, { unique: true, goal: true });
}

/** Cells that may hold `on` must form one connected group (adj: neighbors of each cell in v). */
export function connected(v: number[], adj: number[][], why: string, on: number): Con {
  return {
    v,
    why,
    f(d) {
      const root = v.find((cell) => (d[cell]! & ~on) === 0);
      if (root === undefined) return true;
      const order = new Map<number, number>();
      const low = new Map<number, number>();
      const cuts: number[] = [];
      const walk = (cell: number, parent: number): number => {
        const at = order.size;
        order.set(cell, at);
        let lowest = at;
        let sure = (d[cell]! & ~on) === 0 ? 1 : 0;
        let cut = false;
        for (const to of adj[cell]!) {
          if (to === parent || (d[to]! & on) === 0) continue;
          const seen = order.get(to);
          if (seen !== undefined) {
            lowest = Math.min(lowest, seen);
            continue;
          }
          const below = walk(to, cell);
          sure += below;
          lowest = Math.min(lowest, low.get(to)!);
          if (low.get(to)! >= at && below > 0) cut = true;
        }
        low.set(cell, lowest);
        if (cut && cell !== root) cuts.push(cell);
        return sure;
      };
      walk(root, -1);
      for (const cell of v) {
        if (order.has(cell) || (d[cell]! & on) === 0) continue;
        d[cell]! &= ~on;
        if (d[cell] === 0) return false;
      }
      for (const cell of cuts) d[cell]! &= on;
      return true;
    },
  };
}

/** Lines between points (values above 0) must join all points: a line nothing can bypass is needed. */
export function joined(points: number, ends: [number, number][], why: string): Con {
  const v = ends.map((_, index) => index);
  const at: [number, number][][] = Array.from({ length: points }, () => []);
  for (const [index, [a, b]] of ends.entries()) {
    at[a]!.push([b, index]);
    at[b]!.push([a, index]);
  }
  return {
    v,
    why,
    f(d) {
      const order = new Map<number, number>();
      const walk = (point: number, by: number): number => {
        const mine = order.size;
        order.set(point, mine);
        let low = mine;
        for (const [to, line] of at[point]!) {
          if (line === by || (d[line]! & ~1) === 0) continue;
          const seen = order.get(to);
          if (seen !== undefined) {
            low = Math.min(low, seen);
            continue;
          }
          const below = walk(to, line);
          if (below > mine) d[line]! &= ~1;
          low = Math.min(low, below);
        }
        return low;
      };
      walk(0, -1);
      return order.size === points;
    },
  };
}

/** Edges (1 = drawn) that must close into a single loop. */
export function oneLoop(points: number, ends: [number, number][], why: string): Con {
  const v = ends.map((_, index) => index);
  return {
    v,
    why,
    f(d) {
      const group = Array.from({ length: points }, (_, index) => index);
      const find = (point: number): number => {
        let top = point;
        while (group[top] !== top) top = group[top]!;
        group[point] = top;
        return top;
      };
      let closed = -1;
      let drawn = 0;
      for (const [edge, [a, b]] of ends.entries()) {
        if (d[edge] !== YES) continue;
        drawn += 1;
        const x = find(a);
        const y = find(b);
        if (x === y) closed = x;
        else group[x] = y;
      }
      const sizes = new Map<number, number>();
      for (const [edge, [a]] of ends.entries()) if (d[edge] === YES) sizes.set(find(a), (sizes.get(find(a)) ?? 0) + 1);
      if (closed >= 0) {
        if (sizes.get(find(closed)) !== drawn) return false;
        for (const edge of v) if (d[edge] === EITHER) d[edge] = NO;
        return true;
      }
      // Joining the two ends of one stretch closes a loop, which would leave the others out.
      for (const [edge, [a, b]] of ends.entries()) {
        if (d[edge] !== EITHER) continue;
        const x = find(a);
        if (x === find(b) && sizes.has(x) && sizes.get(x)! < drawn) d[edge] = NO;
      }
      return true;
    },
  };
}

/** White cells (0) make islands, each with one number equal to its size. clue[i] = 0: no number. */
export function islands(clue: number[], adj: number[][], why: string): Con {
  const v = clue.map((_, index) => index);
  return {
    v,
    why,
    f(d) {
      const owner = new Array<number>(clue.length).fill(-1);
      const groups = new Map<number, number[]>();
      const loose: number[][] = [];
      const seen = new Set<number>();
      for (const start of v) {
        if (d[start] !== NO || seen.has(start)) continue;
        const cells = [start];
        seen.add(start);
        for (const cell of cells) {
          for (const to of adj[cell]!) {
            if (d[to] !== NO || seen.has(to)) continue;
            seen.add(to);
            cells.push(to);
          }
        }
        const numbers = cells.filter((cell) => clue[cell]! > 0);
        if (numbers.length > 1) return false;
        if (numbers.length === 0) {
          loose.push(cells);
          continue;
        }
        if (cells.length > clue[numbers[0]!]!) return false;
        groups.set(numbers[0]!, cells);
        for (const cell of cells) owner[cell] = numbers[0]!;
      }
      const reached = new Set<number>();
      for (const [number, cells] of groups) {
        const size = clue[number]!;
        for (const cell of cells) reached.add(cell);
        const room = size - cells.length;
        if (room === 0) {
          for (const cell of cells) for (const to of adj[cell]!) if (owner[to] !== number) d[to]! &= ~NO;
          continue;
        }
        const area = new Set(cells);
        let edge = cells;
        let first: number[] = [];
        for (let step = 1; step <= room && edge.length > 0; step += 1) {
          const further: number[] = [];
          for (const cell of edge) {
            for (const to of adj[cell]!) {
              if (area.has(to) || (d[to]! & NO) === 0) continue;
              if (adj[to]!.some((near) => owner[near]! >= 0 && owner[near] !== number)) continue;
              area.add(to);
              further.push(to);
            }
          }
          if (step === 1) first = further;
          edge = further;
        }
        if (area.size < size) return false;
        if (area.size === size) for (const cell of area) d[cell]! &= NO;
        else if (first.length === 1) d[first[0]!]! &= NO;
        for (const cell of area) reached.add(cell);
      }
      for (const cells of loose) if (cells.some((cell) => !reached.has(cell))) return false;
      for (const cell of v) {
        if ((d[cell]! & NO) === 0) continue;
        const near = new Set(adj[cell]!.map((to) => owner[to]!).filter((number) => number >= 0));
        if (owner[cell]! < 0 && (near.size > 1 || !reached.has(cell))) d[cell]! &= ~NO;
        if (d[cell] === 0) return false;
      }
      return v.every((cell) => d[cell] !== 0);
    },
  };
}

/** The ships (straight runs of 1s) are exactly these lengths. Diagonal contact is ruled out elsewhere. */
export function fleet(w: number, h: number, ships: number[], why: string): Con {
  const v = Array.from({ length: w * h }, (_, index) => index);
  const need = new Map<number, number>();
  for (const ship of ships) need.set(ship, (need.get(ship) ?? 0) + 1);
  const longest = Math.max(...ships);
  const at = (d: Dom, x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? NO : d[y * w + x]!);
  return {
    v,
    why,
    f(d) {
      const done = new Map<number, number>();
      const finished = new Set<number>();
      for (const [dx, dy] of [[1, 0], [0, 1]] as const) {
        for (const cell of v) {
          const x = cell % w;
          const y = Math.floor(cell / w);
          if (d[cell] !== YES || at(d, x - dx, y - dy) === YES) continue;
          let length = 1;
          while (at(d, x + dx * length, y + dy * length) === YES) length += 1;
          if (length > longest) return false;
          if (at(d, x - dx, y - dy) !== NO || at(d, x + dx * length, y + dy * length) !== NO) continue;
          // A single cell counts once, and only when water is on all four sides.
          if (length === 1 && (dx === 0 || at(d, x, y - 1) !== NO || at(d, x, y + 1) !== NO)) continue;
          done.set(length, (done.get(length) ?? 0) + 1);
          for (let step = 0; step < length; step += 1) finished.add(cell + step * (dx + dy * w));
        }
      }
      for (const [length, times] of done) if (times > (need.get(length) ?? 0)) return false;
      for (let length = longest; length > 0; length -= 1) {
        const missing = (need.get(length) ?? 0) - (done.get(length) ?? 0);
        if (missing <= 0) continue;
        const places: number[][] = [];
        for (const [dx, dy] of [[1, 0], [0, 1]] as const) {
          if (length === 1 && dy === 1) continue;
          for (const cell of v) {
            const x = cell % w;
            const y = Math.floor(cell / w);
            if (x + dx * (length - 1) >= w || y + dy * (length - 1) >= h) continue;
            const run = Array.from({ length }, (_, step) => cell + step * (dx + dy * w));
            if (run.some((spot) => (d[spot]! & YES) === 0 || finished.has(spot))) continue;
            if (at(d, x - dx, y - dy) === YES || at(d, x + dx * length, y + dy * length) === YES) continue;
            if (run.some((spot) => at(d, (spot % w) + dy, Math.floor(spot / w) + dx) === YES || at(d, (spot % w) - dy, Math.floor(spot / w) - dx) === YES)) continue;
            places.push(run);
          }
        }
        if (places.length < missing) return false;
        if (missing === 1) for (const spot of places[0]!) if (places.every((run) => run.includes(spot))) d[spot]! &= YES;
        break;
      }
      return true;
    },
  };
}

/** One number's rectangle: it covers the number, has that area, and no other number. */
export function rectangle(w: number, h: number, id: number, spot: number, area: number, others: number[], why: string): Con {
  const boxes: number[][] = [];
  for (let wide = 1; wide <= area; wide += 1) {
    if (area % wide) continue;
    const tall = area / wide;
    const x = spot % w;
    const y = Math.floor(spot / w);
    for (let left = Math.max(0, x - wide + 1); left <= x && left + wide <= w; left += 1) {
      for (let top = Math.max(0, y - tall + 1); top <= y && top + tall <= h; top += 1) {
        const box = Array.from({ length: area }, (_, index) => (top + Math.floor(index / wide)) * w + left + (index % wide));
        if (!box.some((cell) => others.includes(cell))) boxes.push(box);
      }
    }
  }
  const mine = 1 << id;
  const near = [...new Set(boxes.flat())];
  return {
    v: near,
    why,
    f(d) {
      const fits = boxes.filter((box) => box.every((cell) => d[cell]! & mine) && near.every((cell) => d[cell] !== mine || box.includes(cell)));
      if (fits.length === 0) return false;
      const covered = new Set(fits.flat());
      for (const cell of near) if (!covered.has(cell)) d[cell]! &= ~mine;
      for (const cell of fits[0]!) if (fits.every((box) => box.includes(cell))) d[cell] = mine;
      return near.every((cell) => d[cell] !== 0);
    },
  };
}

/** Numbers k and k+1 sit side by side. Values count from 1. */
export function follows(k: number, adj: number[][], why: string): Con {
  const v = adj.map((_, index) => index);
  return {
    v,
    why,
    f(d) {
      for (const [mine, next] of [[1 << k, 1 << (k + 1)], [1 << (k + 1), 1 << k]] as const) {
        const spots = v.filter((cell) => d[cell]! & mine);
        for (const cell of spots) if (!adj[cell]!.some((to) => d[to]! & next)) d[cell]! &= ~mine;
        if (!spots.some((cell) => d[cell]! & mine)) return false;
      }
      return true;
    },
  };
}


/**
 * An area holds exactly two marks: `fits` says which two cells can go together. Strikes cells no
 * such pair uses, and cells outside that every pair rules out (`clears`).
 */
export function twoIn(cells: number[], why: string, fits: (a: number, b: number, d: Dom) => boolean, clears: (a: number, b: number) => number[]): Con {
  const inside = new Set(cells);
  const pairs = cells.flatMap((a, at) => cells.slice(at + 1).map((b) => ({ a, b, out: [...new Set(clears(a, b))].filter((cell) => !inside.has(cell)) })));
  const v = [...new Set([...cells, ...pairs.flatMap(({ out }) => out)])];
  return {
    v,
    why,
    f(d) {
      const sure = cells.filter((cell) => d[cell] === YES);
      let left = 0;
      const hits = new Map<number, number>();
      for (const { a, b, out } of pairs) {
        if (!(d[a]! & YES) || !(d[b]! & YES) || sure.some((cell) => cell !== a && cell !== b)) continue;
        if (!fits(a, b, d) || out.some((cell) => d[cell] === YES)) continue;
        left += 1;
        for (const cell of [a, b, ...out]) hits.set(cell, (hits.get(cell) ?? 0) + 1);
      }
      if (left === 0) return false;
      for (const cell of v) {
        const count = hits.get(cell) ?? 0;
        if (inside.has(cell)) {
          if (count === 0) d[cell]! &= NO;
          else if (count === left) d[cell]! &= YES;
        } else if (count === left) d[cell]! &= NO;
      }
      return v.every((cell) => d[cell] !== 0);
    },
  };
}

/** As many areas as lines, all inside those lines: the lines have no marks to spare elsewhere. */
export function bands(lines: number[][], areas: number[][], why: string): Con {
  const v = lines.flat();
  return {
    v,
    why,
    f(d) {
      for (const whole of [true, false]) {
        for (let wide = 1; wide <= 3; wide += 1) {
          for (let from = 0; from + wide <= lines.length; from += 1) {
            // Neighboring lines hold whole areas, or areas lie inside a few neighboring lines.
            const band = new Set(lines.slice(from, from + wide).flat());
            const inBand = areas.filter((cells) => (whole ? cells.every((cell) => band.has(cell) || !(d[cell]! & YES)) : cells.some((cell) => band.has(cell) && d[cell]! & YES)));
            if (whole) {
              if (inBand.length > wide) return false;
              if (inBand.length < wide) continue;
              const kept = new Set(inBand.flat());
              for (const cell of band) if (!kept.has(cell)) d[cell]! &= NO;
            } else {
              if (inBand.length < wide) return false;
              if (inBand.length > wide) continue;
              for (const cell of inBand.flat()) if (!band.has(cell)) d[cell]! &= NO;
            }
          }
        }
      }
      return v.every((cell) => d[cell] !== 0);
    },
  };
}

/** A line where equal numbers can't both stay (0) and removed cells (1) never sit side by side. */
export function noRepeats(cells: number[], values: number[], why: string): Con {
  return sequence(
    cells,
    why,
    0,
    (state, value, at) => {
      if (value === 1) return state & 1 ? -1 : state | 1;
      const bit = 2 << values[at]!;
      return state & bit ? -1 : (state & ~1) | bit;
    },
    () => true,
  );
}
