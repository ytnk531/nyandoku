import { near8, regionsOf, type Game, mid, type Puzzle, U } from "./base.ts";
import type { Box } from "./draw.ts";
import type { Sound } from "./feel.ts";
import { bridges, edgesOf } from "./lines.ts";
import { openFrom } from "./place.ts";
import { centers } from "./state.ts";

/** Two taps on one cell within this time are a double tap, as in にゃんどく (src/game/tap.ts). */
export const DOUBLE_TAP_MS = 300;

/** What a hand may do to the board. One begin…settle is one step of undo. */
export type Desk = {
  game: Game;
  p: Puzzle;
  box: Box;
  svg: SVGSVGElement;
  locked: readonly boolean[];
  solution: readonly number[];
  state: () => number[];
  begin: () => void;
  /** Takes back the step just made, as if it never happened. */
  retract: () => void;
  draw: () => void;
  settle: (line?: string) => void;
  say: (line: string) => void;
  sound: (sound: Sound, pitch?: number) => void;
  shake: () => void;
  /** Draws `html` over the board until called again. */
  ghost: (html: string) => void;
  late: (cell: number) => void;
  miss: () => void;
  /** The board is solved. */
  over: () => boolean;
};

export type Hand = {
  /** `x`, `y` in board units. */
  down?: (x: number, y: number, event: PointerEvent) => void;
  move?: (x: number, y: number) => void;
  /** `off`: the browser took the gesture away. */
  up?: (off: boolean) => void;
  /** Enter or Space on the cell under the keyboard cursor; `main`: the other action (C; F for a flag). */
  press?: (cell: number, main: boolean) => void;
  /** Ends a tap still waiting for a second one: does it (`go`) or drops it. True if there was one. */
  rest?: (go: boolean) => boolean;
};

export const mateOf = (p: Puzzle, cell: number) => [...p.r!].findIndex((letter, other) => letter === p.r![cell] && other !== cell);
const cellAt = ({ p }: Desk, x: number, y: number) => {
  const [cx, cy] = [Math.floor(x / U), Math.floor(y / U)];
  return cx < 0 || cy < 0 || cx >= p.w || cy >= p.h ? -1 : cy * p.w + cx;
};
/** Every cell between two, so a quick stroke leaves no holes. */
function between(p: Puzzle, from: number, to: number): number[] {
  const [x0, y0, x1, y1] = [from % p.w, Math.floor(from / p.w), to % p.w, Math.floor(to / p.w)];
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  return Array.from({ length: steps }, (_, at) => Math.round(y0 + ((y1 - y0) * (at + 1)) / steps) * p.w + Math.round(x0 + ((x1 - x0) * (at + 1)) / steps));
}
/** Calls `once` for a tap, then `twice` instead if a second one follows on the same cell. */
function taps(once: (cell: number, pointer: boolean) => void, twice: (cell: number) => void) {
  let last = { cell: -1, at: 0 };
  return (cell: number, now = performance.now(), pointer = true) => {
    if (last.cell === cell && now - last.at <= DOUBLE_TAP_MS) {
      last = { cell: -1, at: 0 };
      return twice(cell);
    }
    last = { cell, at: now };
    once(cell, pointer);
  };
}

/** How mines are played. tap: tap opens, double tap flags. slide: press, then slide left to open or right to flag. */
export type MineWay = "tap" | "slide";
/** A lone tap opens only once no second one can follow, and opening can't be taken back: so no longer than needed. */
const MINE_TAP_MS = 280;
/** How far a finger slides before a side counts, in CSS pixels. */
const SLIDE_PX = 16;

/** `choice`: the two buttons over the board that sliding picks from. */
export function mineHand(desk: Desk, way: () => MineWay, choice: HTMLElement): Hand {
  const { p, solution, game } = desk;
  const around = near8(p.w, p.h);
  const mine = (cell: number) => solution[cell] === 1;
  const known = (cell: number) => desk.state()[cell]! > 0;
  const shut = (cell: number) => cell >= 0 && desk.state()[cell]! !== 0 && desk.state()[cell]! !== 2;
  const light = (cells: number[]) => desk.ghost(cells.map((to) => `<rect class="peek" x="${(to % p.w) * U + 2}" y="${Math.floor(to / p.w) * U + 2}" width="${U - 4}" height="${U - 4}" rx="5"/>`).join(""));
  function openAll(cells: number[]) {
    const state = desk.state();
    let hit = false;
    let count = 0;
    for (const cell of cells) {
      if (mine(cell)) {
        state[cell] = 2;
        hit = true;
        continue;
      }
      for (const to of openFrom(p, cell, state)) {
        if (state[to] !== 0) count += 1;
        state[to] = 0;
      }
    }
    if (hit) {
      desk.miss();
      desk.sound("boom");
      desk.shake();
    } else desk.sound(count > 3 ? "spread" : "open");
    desk.settle(hit ? "地雷でした！ 場所はわかったので、このまま続けられます。" : "");
  }
  /** On a number: open everything around it once as many flags stand as it says, or show what is left. */
  function openAround(cell: number) {
    const near = around[cell]!;
    const rest = near.filter((to) => desk.state()[to]! < 0);
    if (rest.length === 0) return desk.ghost("");
    const flags = near.filter(known).length;
    const need = near.filter(mine).length;
    if (game.id !== "usotsuki" && flags === need) {
      desk.begin();
      return openAll(rest);
    }
    light(rest);
    if (game.id !== "usotsuki") desk.say(flags > need ? `まわりの旗が、数字より多くなっています（いま${flags}つ）。` : `旗が${need}つになったら、この数字をタップすると、まわりをまとめてひらけます（いま${flags}つ）。`);
  }
  function open(cell: number) {
    if (desk.state()[cell] === 0) return openAround(cell);
    if (desk.state()[cell] === 2) return desk.ghost("");
    if (desk.state()[cell] === 1) {
      desk.ghost("");
      return desk.say(way() === "tap" ? "旗のマスはひらきません。すばやく2回タップすると、旗を外せます。" : "旗のマスはひらきません。右へすべらせると、旗を外せます。");
    }
    desk.begin();
    openAll([cell]);
  }
  function flag(cell: number) {
    if (!shut(cell)) return;
    desk.begin();
    const put = desk.state()[cell] === 1 ? -1 : 1;
    desk.state()[cell] = put;
    desk.sound(put === 1 ? "flag" : "erase");
    desk.settle();
  }

  // A lone tap, waiting to see whether a second one follows.
  let lone = { cell: -1, timer: 0 };
  function rest(go: boolean): boolean {
    const { cell, timer } = lone;
    if (cell < 0) return false;
    window.clearTimeout(timer);
    lone = { cell: -1, timer: 0 };
    if (go) open(cell);
    else desk.ghost("");
    return true;
  }
  // The cell the two buttons speak for.
  let asked = -1;
  const lit = (side: number) => {
    for (const button of choice.children) button.classList.toggle("on", side !== 0 && (button as HTMLElement).dataset.pick === (side < 0 ? "open" : "flag"));
  };
  function hide() {
    asked = -1;
    choice.hidden = true;
  }
  function ask(cell: number) {
    asked = cell;
    choice.hidden = false;
    choice.lastElementChild!.textContent = desk.state()[cell] === 1 ? "旗を外す" : "旗";
    lit(0);
    const scale = desk.svg.clientWidth / desk.box.w;
    const x = ((cell % p.w) * U + U / 2 - desk.box.x) * scale;
    const y = (Math.floor(cell / p.w) * U - desk.box.y) * scale;
    // Always above the finger, even over the text above the board: under it the hand would hide them.
    choice.style.left = `${Math.max(0, Math.min(desk.svg.clientWidth - choice.offsetWidth, x - choice.offsetWidth / 2))}px`;
    choice.style.top = `${y - choice.offsetHeight - 8}px`;
  }
  const pick = (cell: number, side: number) => {
    hide();
    if (side < 0) open(cell);
    else flag(cell);
  };
  choice.addEventListener("click", (event) => {
    const what = (event.target as HTMLElement).closest<HTMLElement>("[data-pick]")?.dataset.pick;
    if (what && asked >= 0) pick(asked, what === "open" ? -1 : 1);
  });

  let from = { cell: -1, x: 0, closed: false };
  let side = 0;
  return {
    down(x, y) {
      const cell = cellAt(desk, x, y);
      hide();
      from = { cell, x, closed: shut(cell) };
      side = 0;
      if (!from.closed) return desk.ghost("");
      light([cell]);
      if (way() === "slide") ask(cell);
    },
    move(x, y) {
      if (asked >= 0) {
        const far = ((x - from.x) * desk.svg.clientWidth) / desk.box.w;
        side = Math.abs(far) < SLIDE_PX ? 0 : Math.sign(far);
        return lit(side);
      }
      if (from.cell < 0 || cellAt(desk, x, y) === from.cell) return;
      from.cell = -1;
      if (lone.cell < 0) desk.ghost("");
    },
    up(off) {
      const { cell, closed } = from;
      if (off || cell < 0) {
        hide();
        if (lone.cell < 0) desk.ghost("");
        return;
      }
      if (asked >= 0) {
        // Let go in the middle: the buttons stay, to be tapped.
        if (side) pick(asked, side);
        return;
      }
      if (way() === "tap" && closed) {
        if (lone.cell === cell) {
          rest(false);
          return flag(cell);
        }
        rest(true);
        // The tap before may have opened this cell too, or finished the board.
        if (desk.over() || !shut(cell)) return;
        light([cell]);
        lone = { cell, timer: window.setTimeout(() => rest(true), MINE_TAP_MS) };
        return;
      }
      rest(true);
      if (!desk.over()) open(cell);
    },
    press(cell, main) {
      hide();
      if (main) flag(cell);
      else open(cell);
    },
    rest(go) {
      hide();
      return rest(go);
    },
  };
}

/** にゃんどく's own hand: tap for ×, double tap for the thing itself, drag for many ×. */
export function placeHand(desk: Desk): Hand {
  const put = (cell: number, value: number) => {
    desk.state()[cell] = value;
  };
  function toggle(cell: number, was: number) {
    desk.begin();
    put(cell, was === 1 ? -1 : 1);
    desk.sound(was === 1 ? "erase" : "put");
    desk.settle();
  }
  const tap = taps(
    (cell, pointer) => {
      if (desk.locked[cell]) return;
      desk.begin();
      const to = desk.state()[cell] === 0 ? -1 : 0;
      put(cell, to);
      if (pointer && to === 0) desk.late(cell);
      desk.sound(to === 0 ? "mark" : "erase");
      desk.settle();
    },
    (cell) => {
      if (desk.locked[cell]) return;
      desk.retract();
      toggle(cell, desk.state()[cell]!);
    },
  );
  let stroke: { from: number; last: number; value: number; moved: boolean } | null = null;
  return {
    down(x, y) {
      const cell = cellAt(desk, x, y);
      stroke = cell < 0 ? null : { from: cell, last: cell, value: desk.state()[cell] === 0 ? -1 : 0, moved: false };
    },
    move(x, y) {
      const cell = cellAt(desk, x, y);
      if (!stroke || cell < 0 || cell === stroke.last) return;
      const way = between(desk.p, stroke.last, cell);
      if (!stroke.moved) {
        desk.begin();
        stroke.moved = true;
        way.unshift(stroke.from);
      }
      stroke.last = cell;
      for (const at of way) {
        const now = desk.state()[at]!;
        if (desk.locked[at] || (stroke.value === 0 ? now >= 0 : now !== 0)) continue;
        put(at, stroke.value);
        desk.sound(stroke.value === 0 ? "mark" : "erase");
      }
      desk.draw();
    },
    up(off) {
      const was = stroke;
      stroke = null;
      if (!was) return;
      if (was.moved) desk.settle();
      else if (!off) tap(was.from);
    },
    press(cell, main) {
      if (desk.locked[cell]) return;
      if (main) toggle(cell, desk.state()[cell]!);
      else tap(cell, performance.now(), false);
    },
  };
}

/**
 * A pen in hand: drag to draw, start on the same mark to rub out. A stroke fills blanks only, so
 * it never spoils other marks; the cell first touched always takes the pen.
 */
export function penHand(desk: Desk, pen: () => number, memo: () => boolean, note: (cell: number, value: number) => void): Hand {
  const { game, p } = desk;
  const straight = game.id === "oekaki" || game.id === "fune";
  let stroke: { from: number; last: number; value: number; axis: "" | "x" | "y"; laid: number; run: number } | null = null;
  const magnet = game.id === "jishaku";
  const tank = game.id === "suisou";
  const tanks = tank ? regionsOf(p.r!) : [];
  const row = (cell: number) => Math.floor(cell / p.w);

  function put(cell: number, value: number, first = false) {
    const state = desk.state();
    if (desk.locked[cell]) return false;
    if (magnet) {
      const mate = mateOf(p, cell);
      const [here, there] = value === 1 ? [1, 2] : [value, value];
      if (state[cell] === here || (!first && state[cell]! >= 0 && value >= 0)) return false;
      state[cell] = here;
      state[mate] = there;
      return true;
    }
    if (state[cell] === value) return false;
    if (!first && (value < 0 ? state[cell] !== pen() : state[cell]! >= 0)) return false;
    state[cell] = value;
    return true;
  }
  /** Water stands level: `top` is the highest row it reaches in this tank, air the rows above. */
  function fill(cells: number[], top: number, value: number) {
    const state = desk.state();
    let changed = false;
    for (const cell of cells) {
      const under = row(cell) >= top;
      const to = value === 1 ? (under ? 1 : state[cell] === 1 ? -1 : state[cell]!) : !under || row(cell) === top ? 0 : state[cell] === 0 ? -1 : state[cell]!;
      if (state[cell] === to) continue;
      state[cell] = to;
      changed = true;
    }
    return changed;
  }
  let dry: (() => void) | null = null;
  const tankOf = (cell: number) => tanks.find((cells) => cells.includes(cell))!;
  function pour(cell: number, first: boolean) {
    const state = desk.state();
    const cells = tankOf(cell);
    const value = pen();
    if (first && state[cell] === value) {
      // The same again takes it away, but only if the finger then lifts: it may be about to drag.
      dry = () => {
        for (const to of cells) if (state[to] === value && (value === 1 ? row(to) <= row(cell) : row(to) >= row(cell))) state[to] = -1;
        desk.sound("erase");
      };
      return;
    }
    if (fill(cells, row(cell), value)) desk.sound(value === 1 ? "water" : "mark", p.h - row(cell));
  }
  const pitchOf = () => (stroke ? stroke.laid : 0);
  function strokeSound(value: number) {
    if (value < 0) desk.sound("erase");
    else if (value === 0) desk.sound("mark");
    else desk.sound(stroke && stroke.laid > 1 ? "step" : "put", pitchOf());
  }
  const showRun = () => {
    if (!stroke || !straight || stroke.run < 2 || stroke.value !== 1) return desk.ghost("");
    const [x, y] = mid(stroke.last, p.w);
    desk.ghost(`<g class="bubble"><rect x="${x - 15}" y="${y - 58}" width="30" height="26" rx="9"/><text x="${x}" y="${y - 45}" font-size="18" text-anchor="middle" dominant-baseline="central">${stroke.run}</text></g>`);
  };
  function start(cell: number, value: number) {
    desk.begin();
    stroke = { from: cell, last: cell, value, axis: "", laid: 0, run: 1 };
    if (put(cell, value, true)) {
      stroke.laid = 1;
      strokeSound(value);
    }
  }
  return {
    down(x, y, event) {
      const cell = cellAt(desk, x, y);
      if (cell < 0 || desk.locked[cell]) return;
      if (memo()) return note(cell, pen());
      dry = null;
      if (tank) {
        desk.begin();
        stroke = { from: cell, last: cell, value: pen(), axis: "", laid: 0, run: 1 };
        pour(cell, true);
        return desk.draw();
      }
      // The right mouse button is the other pen.
      const other = event.button === 2 ? game.pens!.find(([value]) => value !== pen())![0] : pen();
      const now = desk.state()[cell]!;
      start(cell, now === other ? -1 : other);
      desk.draw();
    },
    move(x, y) {
      if (!stroke) return;
      if (tank) {
        const cells = tankOf(stroke.from);
        const top = Math.max(0, Math.min(p.h - 1, Math.floor(y / U)));
        if (top === row(stroke.last)) return;
        stroke.last = top * p.w;
        dry = null;
        // Below its floor, the tank is empty.
        if (fill(cells, top, pen())) desk.sound(pen() === 1 ? "water" : "mark", p.h - top);
        return desk.draw();
      }
      let cell = cellAt(desk, x, y);
      if (straight) {
        const [fx, fy] = mid(stroke.from, p.w);
        if (!stroke.axis && Math.max(Math.abs(x - fx), Math.abs(y - fy)) > U * 0.6) stroke.axis = Math.abs(x - fx) > Math.abs(y - fy) ? "x" : "y";
        const [cx, cy] = [Math.max(0, Math.min(p.w - 1, Math.floor(x / U))), Math.max(0, Math.min(p.h - 1, Math.floor(y / U)))];
        cell = stroke.axis === "x" ? row(stroke.from) * p.w + cx : stroke.axis === "y" ? cy * p.w + (stroke.from % p.w) : stroke.from;
      }
      if (cell < 0 || cell === stroke.last) return;
      // One magnet per touch: a drag across the board would only scatter them.
      if (magnet && stroke.value !== 0) return;
      for (const at of between(p, stroke.last, cell)) {
        stroke.last = at;
        if (!put(at, stroke.value)) continue;
        stroke.laid += 1;
        strokeSound(stroke.value);
      }
      stroke.run = Math.max(Math.abs((stroke.last % p.w) - (stroke.from % p.w)), Math.abs(row(stroke.last) - row(stroke.from))) + 1;
      showRun();
      desk.draw();
    },
    up() {
      if (!stroke) return;
      dry?.();
      dry = null;
      stroke = null;
      desk.ghost("");
      desk.settle();
    },
    press(cell) {
      if (desk.locked[cell]) return;
      if (memo()) return note(cell, pen());
      if (tank) {
        desk.begin();
        pour(cell, true);
        dry?.();
        dry = null;
      } else {
        start(cell, desk.state()[cell] === pen() ? -1 : pen());
        stroke = null;
      }
      desk.settle();
    },
  };
}

/** Each tap goes on to the next value, then back to blank. */
export function cycleHand(desk: Desk): Hand {
  const values = desk.game.values(desk.p);
  const step = (cell: number) => {
    if (desk.locked[cell]) return;
    const state = desk.state();
    desk.begin();
    const at = values.indexOf(state[cell]!);
    state[cell] = values[at + 1] ?? -1;
    desk.sound(state[cell]! < 0 ? "erase" : "put");
    desk.settle();
  };
  let from = -1;
  return {
    down(x, y) {
      from = cellAt(desk, x, y);
    },
    move(x, y) {
      if (cellAt(desk, x, y) !== from) from = -1;
    },
    up(off) {
      if (!off && from >= 0) step(from);
    },
    press: step,
  };
}

/** Numbers run on under the finger: from any number on the board, upwards or down. */
export type Road = { next: number; up: boolean };
export function pathHand(desk: Desk, road: Road): Hand {
  const { p, locked } = desk;
  const all = p.w * p.h;
  const near = (a: number, b: number) => Math.abs((a % p.w) - (b % p.w)) + Math.abs(Math.floor(a / p.w) - Math.floor(b / p.w)) === 1;
  const has = (value: number) => desk.state().includes(value);
  /** Makes `next` the first missing number from `value` on, in the way we are going. */
  function aim(value: number) {
    const dir = road.up ? 1 : -1;
    for (let at = value; at >= 1 && at <= all; at += dir) if (!has(at)) return void (road.next = at);
    const left = Array.from({ length: all }, (_, at) => at + 1).filter((at) => !has(at));
    road.next = left.sort((a, b) => Math.abs(a - value) - Math.abs(b - value))[0] ?? 0;
  }
  function pick(value: number) {
    // Go on towards whichever side is still open.
    if (value < all && !has(value + 1)) road.up = true;
    else if (value > 1 && !has(value - 1)) road.up = false;
    aim(value);
  }
  const lay = (cell: number) => {
    const state = desk.state();
    if (!road.next || state[cell]! >= 0) return false;
    state[cell] = road.next;
    desk.sound("step", road.next);
    aim(road.next);
    return true;
  };
  const tap = taps(
    (cell) => {
      const value = desk.state()[cell]!;
      if (value >= 0) {
        pick(value);
        return desk.draw();
      }
      desk.begin();
      lay(cell);
      desk.settle();
    },
    (cell) => {
      const state = desk.state();
      const value = state[cell]!;
      if (value < 0 || locked[cell]) return desk.draw();
      desk.begin();
      state[cell] = -1;
      road.next = value;
      desk.sound("erase");
      desk.settle();
    },
  );
  let stroke: { trail: number[]; from: number; laid: Set<number>; begun: boolean } | null = null;
  return {
    down(x, y) {
      const cell = cellAt(desk, x, y);
      stroke = cell < 0 ? null : { trail: [cell], from: cell, laid: new Set(), begun: false };
    },
    move(x, y) {
      if (!stroke) return;
      const to = cellAt(desk, x, y);
      const state = desk.state();
      const here = stroke.trail.at(-1)!;
      if (to < 0 || to === here) return;
      if (!stroke.begun) {
        desk.begin();
        stroke.begun = true;
        if (state[here]! < 0) {
          lay(here);
          stroke.laid.add(here);
        } else pick(state[here]!);
      }
      for (const cell of between(p, here, to)) {
        const at = stroke.trail.at(-1)!;
        if (cell === at) continue;
        if (cell === stroke.trail.at(-2)) {
          // Going back over the last step takes it back.
          stroke.trail.pop();
          if (stroke.laid.delete(at)) {
            road.next = state[at]!;
            state[at] = -1;
            desk.sound("erase");
          }
          continue;
        }
        if (!near(at, cell)) break;
        const dir = road.up ? 1 : -1;
        if (state[cell] === state[at]! + dir) {
          stroke.trail.push(cell);
          aim(state[cell]!);
        } else if (state[cell]! < 0 && road.next === state[at]! + dir) {
          lay(cell);
          stroke.laid.add(cell);
          stroke.trail.push(cell);
        } else break;
      }
      desk.draw();
    },
    up(off) {
      const was = stroke;
      stroke = null;
      if (!was) return;
      if (was.begun) desk.settle();
      else if (!off) tap(was.from);
    },
    press(cell, main) {
      if (main && desk.state()[cell]! >= 0 && !locked[cell]) {
        desk.begin();
        road.next = desk.state()[cell]!;
        desk.state()[cell] = -1;
        return desk.settle();
      }
      tap(cell, performance.now(), false);
    },
  };
}

/** Trace along the dots to draw (or, starting on a line, to rub out); tap between dots for line, ×, blank. */
export function edgeHand(desk: Desk): Hand {
  const { p } = desk;
  const spots = centers(desk.game, p);
  const edges = new Map(edgesOf(p.w, p.h).map(([a, b], edge) => [`${a}-${b}`, edge]));
  const edgeOf = (a: number, b: number) => edges.get(a < b ? `${a}-${b}` : `${b}-${a}`)!;
  const wide = p.w + 1;
  const pointAt = (x: number, y: number) => Math.max(0, Math.min(p.h, Math.round(y / U))) * wide + Math.max(0, Math.min(p.w, Math.round(x / U)));
  const spotOf = (point: number): [number, number] => [(point % wide) * U, Math.floor(point / wide) * U];
  let stroke: { x: number; y: number; point: number; begun: boolean; value: number; laid: number; wandered: boolean } | null = null;
  function step(edge: number) {
    const state = desk.state();
    desk.begin();
    state[edge] = state[edge]! < 0 ? 1 : state[edge] === 1 ? 0 : -1;
    desk.sound(state[edge] === 1 ? "put" : state[edge] === 0 ? "mark" : "erase");
    desk.settle();
  }
  return {
    down(x, y) {
      stroke = { x, y, point: pointAt(x, y), begun: false, value: 1, laid: 0, wandered: false };
    },
    move(x, y) {
      if (!stroke) return;
      if (Math.hypot(x - stroke.x, y - stroke.y) > U * 0.35) stroke.wandered = true;
      const state = desk.state();
      for (let guard = 0; guard < 40; guard += 1) {
        const [px, py] = spotOf(stroke.point);
        const [dx, dy] = [x - px, y - py];
        const far = Math.max(Math.abs(dx), Math.abs(dy));
        // Past the middle of a gap counts as reaching the next dot.
        if (far < U * 0.62) break;
        const to = stroke.point + (Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : Math.sign(dy) * wide);
        const [tx, ty] = [(px / U) + (Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : 0), (py / U) + (Math.abs(dx) > Math.abs(dy) ? 0 : Math.sign(dy))];
        if (tx < 0 || ty < 0 || tx > p.w || ty > p.h) break;
        const edge = edgeOf(stroke.point, to);
        if (!stroke.begun) {
          desk.begin();
          stroke.begun = true;
          stroke.value = state[edge] === 1 ? -1 : 1;
        }
        if (stroke.value === 1 ? state[edge] !== 1 : state[edge] === 1) {
          state[edge] = stroke.value;
          stroke.laid += 1;
          if (stroke.value === 1) desk.sound("step", stroke.laid);
          else desk.sound("erase");
        }
        stroke.point = to;
      }
      const [px, py] = spotOf(stroke.point);
      desk.ghost(stroke.wandered && stroke.value === 1 ? `<path class="reach" d="M${px} ${py}L${x} ${y}"/><circle class="reach-end" cx="${px}" cy="${py}" r="7"/>` : "");
      desk.draw();
    },
    up(off) {
      const was = stroke;
      stroke = null;
      desk.ghost("");
      if (!was) return;
      if (was.begun) return desk.settle();
      if (off || was.wandered) return desk.draw();
      let best = -1;
      let least = U * 0.62;
      for (const [edge, [cx, cy]] of spots.entries()) {
        const far = Math.abs(cx - was.x) + Math.abs(cy - was.y);
        if (far < least) [least, best] = [far, edge];
      }
      if (best >= 0) step(best);
    },
    press: step,
  };
}

/** Drag from an island towards the next one, or tap between two: one bridge, two, none. */
export function bridgeHand(desk: Desk): Hand {
  const { p } = desk;
  const { ends, crossing } = bridges(p);
  const islands = p.o!.map((cell) => mid(cell, p.w));
  let stroke: { island: number; x: number; y: number; line: number; far: boolean } | null = null;
  function build(line: number) {
    const state = desk.state();
    const against = crossing.flatMap(([a, b]) => (a === line ? [b] : b === line ? [a] : [])).filter((other) => state[other]! > 0);
    if (state[line]! <= 0 && against.length) {
      desk.sound("no");
      desk.shake();
      desk.say("橋は、ほかの橋と交差できません。");
      return desk.draw();
    }
    desk.begin();
    state[line] = state[line]! <= 0 ? 1 : state[line] === 1 ? 2 : -1;
    desk.sound(state[line]! > 0 ? "wood" : "erase");
    desk.settle();
  }
  /** The line under a tap: along its whole length, not only at its middle. */
  function lineAt(x: number, y: number): number {
    let best = -1;
    let least = U * 0.5;
    for (const [line, [a, b]] of ends.entries()) {
      const [[ax, ay], [bx, by]] = [islands[a]!, islands[b]!];
      const flat = ay === by;
      const along = flat ? Math.max(ax + 14 - x, x - bx + 14, 0) : Math.max(ay + 14 - y, y - by + 14, 0);
      const aside = Math.abs(flat ? y - ay : x - ax);
      // Where two lines cross, the one whose middle is nearer.
      const far = aside + along + Math.hypot(x - (ax + bx) / 2, y - (ay + by) / 2) * 0.02;
      if (far < least) [least, best] = [far, line];
    }
    return best;
  }
  return {
    down(x, y) {
      stroke = { island: islands.findIndex(([ix, iy]) => Math.hypot(x - ix, y - iy) < U * 0.55), x, y, line: -1, far: false };
    },
    move(x, y) {
      if (!stroke) return;
      const [dx, dy] = [x - stroke.x, y - stroke.y];
      stroke.far ||= Math.hypot(dx, dy) > U * 0.4;
      if (stroke.island < 0 || !stroke.far) return;
      const from = islands[stroke.island]!;
      const flat = Math.abs(dx) > Math.abs(dy);
      stroke.line = ends.findIndex(([a, b]) => {
        if (a !== stroke!.island && b !== stroke!.island) return false;
        const to = islands[a === stroke!.island ? b : a]!;
        return flat ? to[1] === from[1] && Math.sign(to[0] - from[0]) === Math.sign(dx) : to[0] === from[0] && Math.sign(to[1] - from[1]) === Math.sign(dy);
      });
      const line = stroke.line < 0 ? null : ends[stroke.line]!;
      const to = line ? islands[line[0] === stroke.island ? line[1] : line[0]]! : null;
      desk.ghost(to ? `<path class="reach" d="M${from[0]} ${from[1]}L${to[0]} ${to[1]}"/><circle class="reach-ring" cx="${to[0]}" cy="${to[1]}" r="19"/><circle class="reach-ring" cx="${from[0]}" cy="${from[1]}" r="19"/>` : `<circle class="reach-ring" cx="${from[0]}" cy="${from[1]}" r="19"/>`);
    },
    up(off) {
      const was = stroke;
      stroke = null;
      desk.ghost("");
      if (!was || off) return;
      if (was.line >= 0) return build(was.line);
      if (was.far || was.island >= 0) return;
      const line = lineAt(was.x, was.y);
      if (line >= 0) build(line);
    },
    press: build,
  };
}

/** Drag from corner to corner around one number; tap a rectangle to take it away. */
export function rectHand(desk: Desk): Hand {
  const { p } = desk;
  const need = (id: number) => desk.solution.filter((value) => value === id).length;
  function boxOf(from: number, to: number) {
    const [x1, x2] = [from % p.w, to % p.w].sort((a, b) => a - b) as [number, number];
    const [y1, y2] = [Math.floor(from / p.w), Math.floor(to / p.w)].sort((a, b) => a - b) as [number, number];
    const cells: number[] = [];
    for (let y = y1; y <= y2; y += 1) for (let x = x1; x <= x2; x += 1) cells.push(y * p.w + x);
    return { cells, x1, y1, wide: x2 - x1 + 1, tall: y2 - y1 + 1, ids: p.o!.flatMap((spot, id) => (cells.includes(spot) ? [id] : [])) };
  }
  function show(from: number, to: number) {
    const { cells, x1, y1, wide, tall, ids } = boxOf(from, to);
    const fits = ids.length === 1 && need(ids[0]!) === cells.length;
    const [cx, cy] = [(x1 + wide / 2) * U, y1 * U];
    const top = Math.max(16, cy - 16);
    desk.ghost(
      `<rect class="frame ${fits ? "fits" : ids.length > 1 ? "over" : ""}" x="${x1 * U + 1}" y="${y1 * U + 1}" width="${wide * U - 2}" height="${tall * U - 2}" rx="6"/><g class="bubble ${fits ? "fits" : ""}"><rect x="${cx - 17}" y="${top - 14}" width="34" height="28" rx="9"/><text x="${cx}" y="${top}" font-size="19" text-anchor="middle" dominant-baseline="central">${cells.length}</text></g>`,
    );
  }
  function cut(from: number, to: number) {
    const state = desk.state();
    const { cells, ids } = boxOf(from, to);
    desk.ghost("");
    const old = state[from]!;
    if (cells.length === 1 && (old >= 0 || need(ids[0] ?? -1) !== 1)) {
      if (old < 0) return desk.draw();
      desk.begin();
      for (const [cell, value] of state.entries()) if (value === old) state[cell] = -1;
      desk.sound("erase");
      return desk.settle();
    }
    if (ids.length !== 1) {
      desk.sound("no");
      desk.say(ids.length ? "数字が2つ以上入っています。1つだけになるように囲みます。" : "数字が入っていません。数字を1つ入れて囲みます。");
      return desk.draw();
    }
    desk.begin();
    const gone = new Set([ids[0]!, ...cells.map((cell) => state[cell]!)]);
    for (const [cell, value] of state.entries()) if (gone.has(value)) state[cell] = -1;
    for (const cell of cells) state[cell] = ids[0]!;
    const fits = need(ids[0]!) === cells.length;
    desk.sound(fits ? "put" : "mark");
    desk.settle(fits ? "" : `「${need(ids[0]!)}」なので、${need(ids[0]!)}マスになるように囲みます（いま${cells.length}マス）。`);
  }
  let stroke: { from: number; last: number } | null = null;
  let anchor = -1;
  return {
    down(x, y) {
      const cell = cellAt(desk, x, y);
      stroke = cell < 0 ? null : { from: cell, last: cell };
    },
    move(x, y) {
      if (!stroke) return;
      const [cx, cy] = [Math.max(0, Math.min(p.w - 1, Math.floor(x / U))), Math.max(0, Math.min(p.h - 1, Math.floor(y / U)))];
      const cell = cy * p.w + cx;
      if (cell === stroke.last) return;
      stroke.last = cell;
      desk.sound("mark");
      show(stroke.from, cell);
    },
    up(off) {
      const was = stroke;
      stroke = null;
      desk.ghost("");
      if (was && !off) cut(was.from, was.last);
    },
    press(cell) {
      if (anchor < 0) {
        anchor = cell;
        show(cell, cell);
        return desk.say("もう1つの角へ動いて、Enter で囲みます。");
      }
      const from = anchor;
      anchor = -1;
      cut(from, cell);
    },
  };
}
