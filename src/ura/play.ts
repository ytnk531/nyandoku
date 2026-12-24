import { type Game, mid, type Puzzle, solutionOf, U } from "./base.ts";
import { type Hint, findHint } from "./engine.ts";
import { LEVELS, PER_LEVEL } from "./games.ts";
import { bridges } from "./lines.ts";
import { openFrom } from "./place.ts";
import { centers, isSolved, lockedCells, startState } from "./state.ts";
import { dropBoard, keepBoard, loadBoard, markDone } from "./store.ts";

const el = <T extends HTMLElement = HTMLElement>(root: ParentNode, name: string) => root.querySelector<T>(`[data-at="${name}"]`)!;

/** Draws one board into `root` and runs it. Returns a function that lets go of its listeners. */
export function playBoard(root: HTMLElement, game: Game, p: Puzzle, at: number, onNext: (() => void) | null): () => void {
  const solution = solutionOf(game, p);
  const locked = lockedCells(game, p, solution.length);
  const spots = centers(game, p);
  const values = game.values(p);
  const pad = game.kind === "pad";
  const kept = loadBoard(game.id, at, solution.length);
  let state = kept?.state ?? startState(game, p);
  // A saved board never overrides what is printed on it.
  for (const [cell, fixed] of locked.entries()) if (fixed) state[cell] = solution[cell]!;
  let notes = kept?.notes ?? solution.map(() => 0);
  const past: { state: number[]; notes: number[] }[] = [];
  let future: { state: number[]; notes: number[] }[] = [];
  let cursor = Math.max(0, locked.indexOf(false));
  let showCursor = pad;
  let memo = false;
  let flagging = false;
  let finished = false;
  let wrong = new Set<number>();
  let hint: Hint | null = null;
  let anchor = -1;
  let preview: number[] = [];

  const [top, right, bottom, left] = game.margin?.(p) ?? [0, 0, 0, 0];
  const edge = 0.05;
  const box = { x: -(left + edge) * U, y: -(top + edge) * U, w: (p.w + left + right + edge * 2) * U, h: (p.h + top + bottom + edge * 2) * U };
  const under = game.under(p);

  root.innerHTML = `
    <div class="table" style="--ratio:${(box.w / box.h).toFixed(4)}">
      <svg data-at="board" data-testid="ura-board" class="board k-${game.kind}" viewBox="${box.x} ${box.y} ${box.w} ${box.h}" role="application" tabindex="0"
        aria-label="${game.name}の盤。矢印キーで動き、${pad ? "数字キーで入れます" : "スペースで切りかえます"}"></svg>
    </div>
    <p class="say" data-at="say" data-testid="ura-say" role="status"></p>
    <div data-at="after" hidden></div>
    <div data-at="controls">
      ${pad ? `<div class="keys" data-at="keys">${values.map((value) => `<button type="button" data-value="${value}">${game.label(value)}</button>`).join("")}<button type="button" data-value="-1" aria-label="消す">消す</button></div>` : ""}
      ${game.kind === "mine" ? `<div class="modes" role="group" aria-label="タップしたとき"><button type="button" data-at="open" aria-pressed="true">開く</button><button type="button" data-at="flag" aria-pressed="false">旗</button></div>` : ""}
      <div class="tools">
        <button type="button" data-at="undo">もどす</button>
        <button type="button" data-at="redo">すすむ</button>
        ${pad ? `<button type="button" data-at="memo" aria-pressed="false">メモ</button>` : ""}
        <button type="button" data-at="check">確かめる</button>
        <button type="button" data-at="hint" data-testid="ura-hint">ヒント</button>
        <button type="button" data-at="reset">最初から</button>
      </div>
    </div>`;
  const board = root.querySelector<SVGSVGElement>("svg")!;
  const say = (line: string) => {
    el(root, "say").textContent = line;
  };

  const cellBox = (cell: number, cls: string) => {
    const [x, y] = spots[cell]!;
    return game.kind === "edge" || game.kind === "bridge" ? `<circle class="${cls}" cx="${x}" cy="${y}" r="11"/>` : `<rect class="${cls}" x="${x - U / 2}" y="${y - U / 2}" width="${U}" height="${U}"/>`;
  };
  function draw() {
    const twin = pad && showCursor && state[cursor]! >= 0 ? state[cursor] : undefined;
    const shades = finished
      ? ""
      : (hint?.area.filter((cell) => cell < state.length).map((cell) => cellBox(cell, "look")).join("") ?? "") +
        (twin === undefined ? "" : state.map((value, cell) => (value === twin && !(p.b?.[cell] === "#") ? cellBox(cell, "twin") : "")).join(""));
    const marks = state.map((value, cell) => {
      const given = locked[cell] && p.g?.[cell] === "1";
      if (value < 0 || (locked[cell] && !given)) return noteText(cell);
      const [x, y] = spots[cell]!;
      const drawn = game.mark(value, x, y, cell, p, state);
      return given ? `<g class="given">${drawn}</g>` : drawn;
    });
    const front = [...wrong].map((cell) => cellBox(cell, "wrong")).join("") + (hint && !finished ? cellBox(hint.cell, hint.trial ? "target" : "none") : "") + preview.map((cell) => cellBox(cell, "preview")).join("");
    const mark = showCursor && !finished ? cellBox(cursor, "cursor") : "";
    board.innerHTML = under + shades + marks.join("") + (game.over?.(p, state) ?? "") + front + mark;
    el<HTMLButtonElement>(root, "undo").disabled = past.length === 0;
    el<HTMLButtonElement>(root, "redo").disabled = future.length === 0;
  }
  function noteText(cell: number): string {
    const mask = notes[cell]!;
    if (!mask || state[cell]! >= 0) return "";
    const [x, y] = spots[cell]!;
    const shown = values.filter((value) => mask & (1 << value));
    // Digits keep their place, as people pencil them in; long lists just run on.
    if (values.length > 9) return `<text class="memo" x="${x}" y="${y}" font-size="9" text-anchor="middle" dominant-baseline="central">${shown.join(" ")}</text>`;
    return shown
      .map((value) => {
        const slot = values.indexOf(value);
        return `<text class="memo" x="${x + ((slot % 3) - 1) * 11}" y="${y + (Math.floor(slot / 3) - 1) * 11}" font-size="10.5" text-anchor="middle" dominant-baseline="central">${game.label(value)}</text>`;
      })
      .join("");
  }

  function remember() {
    past.push({ state: [...state], notes: [...notes] });
    if (past.length > 300) past.shift();
    future = [];
  }
  function settle(line = "") {
    wrong = new Set();
    hint = null;
    say(line);
    if (isSolved(game, solution, state)) return finish();
    keepBoard(game.id, at, state, notes);
    draw();
  }
  function finish() {
    finished = true;
    markDone(game.id, at);
    // Unmarked cells stay as they are; mines still hidden get their flags.
    if (game.kind === "mine") state = solution.map((value) => value);
    draw();
    el(root, "controls").hidden = true;
    say("");
    const after = el(root, "after");
    after.hidden = false;
    after.innerHTML = `<div class="cleared" data-testid="ura-cleared"><p class="cleared-line">${p.t ? `絵は「${p.t}」でした` : "解けました"}</p><p>窓にあかりがつきました。</p>${onNext ? `<button type="button" class="main" data-at="next" data-testid="ura-next">つぎの問題</button>` : ""}<button type="button" class="plain" data-at="again">もう一度解く</button></div>`;
    if (onNext) el(root, "next").addEventListener("click", onNext);
    el(root, "again").addEventListener("click", restart);
    (after.querySelector("button") as HTMLButtonElement).focus({ preventScroll: true });
  }
  function restart() {
    dropBoard(game.id, at);
    state = startState(game, p);
    notes = solution.map(() => 0);
    past.length = 0;
    future = [];
    wrong = new Set();
    hint = null;
    finished = false;
    el(root, "controls").hidden = false;
    el(root, "after").hidden = true;
    say("");
    draw();
  }

  const put = (cell: number, value: number) => {
    if (locked[cell]) return;
    state[cell] = value;
    // A magnet's halves go together.
    if (game.id === "jishaku") {
      const mate = [...p.r!].findIndex((letter, other) => letter === p.r![cell] && other !== cell);
      state[mate] = value > 0 ? 3 - value : value;
    }
  };
  const after = (value: number) => {
    const at = values.indexOf(value);
    return value < 0 ? values[0]! : (values[at + 1] ?? -1);
  };

  function openCell(cell: number) {
    const s = solution;
    if (state[cell] === 1) return;
    if (state[cell] === 0) {
      // On an open number whose flags are all set, a tap opens the rest around it.
      if (game.id !== "jirai") return;
      const near = aroundOf(cell);
      if (near.filter((to) => state[to] === 1).length !== near.filter((to) => s[to] === 1).length) return;
      const rest = near.filter((to) => state[to]! < 0);
      if (rest.length === 0) return;
      remember();
      openAll(rest);
      return;
    }
    remember();
    openAll([cell]);
  }
  const aroundOf = (cell: number) => {
    const out: number[] = [];
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
      const x = (cell % p.w) + dx;
      const y = Math.floor(cell / p.w) + dy;
      if ((dx || dy) && x >= 0 && y >= 0 && x < p.w && y < p.h) out.push(y * p.w + x);
    }
    return out;
  };
  function openAll(cells: number[]) {
    let hit = false;
    for (const cell of cells) {
      if (solution[cell] === 1) {
        state[cell] = 1;
        hit = true;
      } else for (const to of openFrom(p, cell, state)) state[to] = 0;
    }
    settle(hit ? "そこは地雷でした。旗を立てておきます。" : "");
  }
  function toggleFlag(cell: number) {
    if (state[cell] === 0) return;
    remember();
    state[cell] = state[cell] === 1 ? -1 : 1;
    settle();
  }
  function enter(value: number) {
    if (finished || locked[cursor]) return;
    showCursor = true;
    remember();
    if (memo && value >= 0) {
      if (state[cursor]! >= 0) state[cursor] = -1;
      notes[cursor]! ^= 1 << value;
    } else {
      state[cursor] = state[cursor] === value ? -1 : value;
      if (value < 0) notes[cursor] = 0;
    }
    settle(fullButWrong() ? "全部うまりましたが、どこか違うようです。「確かめる」で探せます。" : "");
  }
  const fullButWrong = () => pad && game.id !== "abc" && state.every((value) => value >= 0) && !isSolved(game, solution, state);

  function cutBox(from: number, to: number): number[] {
    const [x1, x2] = [from % p.w, to % p.w].sort((a, b) => a - b) as [number, number];
    const [y1, y2] = [Math.floor(from / p.w), Math.floor(to / p.w)].sort((a, b) => a - b) as [number, number];
    const out: number[] = [];
    for (let y = y1; y <= y2; y += 1) for (let x = x1; x <= x2; x += 1) out.push(y * p.w + x);
    return out;
  }
  function cut(from: number, to: number) {
    preview = [];
    const cells = cutBox(from, to);
    const old = state[from]!;
    if (cells.length === 1) {
      if (old < 0) return draw();
      remember();
      state = state.map((value) => (value === old ? -1 : value));
      return settle();
    }
    const ids = p.o!.flatMap((spot, id) => (cells.includes(spot) ? [id] : []));
    if (ids.length !== 1) {
      say(ids.length ? "数字が2つ以上入っています。1つだけ囲みます。" : "数字が入っていません。1つだけ囲みます。");
      return draw();
    }
    remember();
    const gone = new Set([ids[0]!, ...cells.map((cell) => state[cell]!)]);
    state = state.map((value, cell) => (cells.includes(cell) ? ids[0]! : gone.has(value) ? -1 : value));
    settle();
  }

  // Pointer: which cell or line is under the finger.
  function hitAt(event: PointerEvent | MouseEvent): number {
    const rect = board.getBoundingClientRect();
    const x = box.x + ((event.clientX - rect.left) / rect.width) * box.w;
    const y = box.y + ((event.clientY - rect.top) / rect.height) * box.h;
    if (game.kind === "edge" || game.kind === "bridge") {
      const ends = game.kind === "bridge" ? bridges(p).ends : null;
      let best = -1;
      let least = game.kind === "edge" ? U * 0.62 : U * 0.55;
      for (const [index, [cx, cy]] of spots.entries()) {
        let far = Math.hypot(x - cx, y - cy);
        if (ends) {
          const [ax, ay] = mid(p.o![ends[index]![0]]!, p.w);
          const reach = ax === cx ? Math.abs(cy - ay) - U * 0.3 : Math.abs(cx - ax) - U * 0.3;
          // Where two lines cross, the one whose middle is nearer.
          far = Math.hypot(x - cx, y - cy) * 0.02 + (ax === cx ? Math.hypot(x - cx, Math.max(0, Math.abs(y - cy) - reach)) : Math.hypot(y - cy, Math.max(0, Math.abs(x - cx) - reach)));
        }
        if (far < least) {
          least = far;
          best = index;
        }
      }
      return best;
    }
    const cx = Math.floor(x / U);
    const cy = Math.floor(y / U);
    return cx < 0 || cy < 0 || cx >= p.w || cy >= p.h ? -1 : cy * p.w + cx;
  }
  let stroke: { value: number; last: number; from: number; moved: boolean } | null = null;
  let press = 0;
  let pressed = false;
  const onDown = (event: PointerEvent) => {
    if (finished || (event.pointerType === "mouse" && event.button !== 0 && event.button !== 2)) return;
    const cell = hitAt(event);
    if (cell < 0) return;
    const second = event.button === 2;
    showCursor = pad;
    cursor = cell;
    if (game.kind === "pad") return draw();
    if (game.kind === "mine") {
      if (second) return toggleFlag(cell);
      pressed = false;
      stroke = { value: 0, last: cell, from: cell, moved: false };
      press = window.setTimeout(() => {
        pressed = true;
        toggleFlag(cell);
      }, 420);
      return;
    }
    board.setPointerCapture(event.pointerId);
    if (game.kind === "rect") {
      stroke = { value: 0, last: cell, from: cell, moved: false };
      preview = [cell];
      return draw();
    }
    if (locked[cell]) return;
    remember();
    const value = second ? (state[cell] === 0 ? -1 : 0) : after(state[cell]!);
    put(cell, value);
    stroke = { value, last: cell, from: cell, moved: false };
    hint = null;
    wrong = new Set();
    draw();
  };
  const onMove = (event: PointerEvent) => {
    if (!stroke) return;
    const cell = hitAt(event);
    if (cell < 0 || cell === stroke.last) return;
    stroke.last = cell;
    stroke.moved = true;
    if (game.kind === "mine") return window.clearTimeout(press);
    if (game.kind === "rect") {
      preview = cutBox(stroke.from, cell);
      return draw();
    }
    // Painting on: only blank cells take the value, so a stroke never overwrites other marks.
    if (game.kind !== "cycle" || game.id === "jishaku" || locked[cell]) return;
    if (stroke.value < 0 ? state[cell]! < 0 : state[cell]! >= 0) return;
    put(cell, stroke.value);
    draw();
  };
  const onUp = (event: PointerEvent) => {
    window.clearTimeout(press);
    const was = stroke;
    stroke = null;
    if (!was) return;
    if (event.type === "pointercancel") {
      preview = [];
      if (game.kind === "rect" || game.kind === "mine") return draw();
    }
    if (game.kind === "mine") {
      if (pressed || was.moved) return;
      if (flagging) toggleFlag(was.from);
      else openCell(was.from);
      return;
    }
    if (game.kind === "rect") return cut(was.from, was.last);
    settle();
  };
  const onMenu = (event: Event) => event.preventDefault();
  board.addEventListener("pointerdown", onDown);
  board.addEventListener("pointermove", onMove);
  board.addEventListener("pointerup", onUp);
  board.addEventListener("pointercancel", onUp);
  board.addEventListener("contextmenu", onMenu);

  function describe() {
    const place = game.kind === "edge" || game.kind === "bridge" ? `線${cursor + 1}` : `${Math.floor(cursor / p.w) + 1}行${(cursor % p.w) + 1}列`;
    const value = state[cursor]!;
    say(`${place} ${value < 0 ? "空き" : game.label(value)}${locked[cursor] ? "（固定）" : ""}`);
  }
  board.addEventListener("keydown", (event) => {
    if (finished || event.ctrlKey || event.metaKey || event.altKey) return;
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    showCursor = true;
    if (step) {
      const [x, y] = spots[cursor]!;
      let best = cursor;
      let least = Number.POSITIVE_INFINITY;
      for (const [index, [cx, cy]] of spots.entries()) {
        const along = (cx - x) * step[0]! + (cy - y) * step[1]!;
        const aside = Math.abs((cx - x) * step[1]!) + Math.abs((cy - y) * step[0]!);
        if (along <= 0 || along + aside * 3 >= least) continue;
        least = along + aside * 3;
        best = index;
      }
      cursor = best;
      if (anchor >= 0) preview = cutBox(anchor, cursor);
      draw();
      describe();
    } else if (pad && values.includes(keyValue(event.key))) {
      enter(keyValue(event.key));
    } else if (event.key === "Backspace" || event.key === "Delete") {
      if (pad) enter(-1);
    } else if (event.key === " " || event.key === "Enter") {
      if (pad || (locked[cursor] && game.kind !== "rect")) return;
      if (game.kind === "mine") openCell(cursor);
      else if (game.kind === "rect") {
        if (anchor < 0) {
          anchor = cursor;
          preview = [cursor];
          draw();
        } else {
          const from = anchor;
          anchor = -1;
          cut(from, cursor);
        }
      } else {
        remember();
        put(cursor, after(state[cursor]!));
        settle();
      }
      if (!finished && game.kind !== "rect") describe();
    } else if (event.key.toLowerCase() === "f" && game.kind === "mine") {
      toggleFlag(cursor);
      if (!finished) describe();
    } else return;
    event.preventDefault();
  });
  const keyValue = (key: string) => (game.id === "abc" ? ["x", "a", "b", "c"].indexOf(key.toLowerCase()) : /^[1-9]$/.test(key) ? Number(key) : -9);

  root.querySelector('[data-at="keys"]')?.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-value]");
    if (button) enter(Number(button.dataset.value));
  });
  for (const [name, on] of [["open", false], ["flag", true]] as const) {
    root.querySelector(`[data-at="${name}"]`)?.addEventListener("click", () => {
      flagging = on;
      el(root, "open").setAttribute("aria-pressed", String(!on));
      el(root, "flag").setAttribute("aria-pressed", String(on));
    });
  }
  root.querySelector('[data-at="memo"]')?.addEventListener("click", () => {
    memo = !memo;
    el(root, "memo").setAttribute("aria-pressed", String(memo));
  });
  const travel = (from: typeof past, to: typeof past) => {
    const step = from.pop();
    if (!step) return;
    to.push({ state: [...state], notes: [...notes] });
    ({ state, notes } = step);
    settle();
  };
  el(root, "undo").addEventListener("click", () => travel(past, future));
  el(root, "redo").addEventListener("click", () => travel(future, past));
  const mistakes = () => state.flatMap((value, cell) => (value >= 0 && value !== solution[cell] ? [cell] : []));
  el(root, "check").addEventListener("click", () => {
    hint = null;
    wrong = new Set(mistakes());
    say(wrong.size ? `違っているところが${wrong.size}か所あります。` : "いまのところ、まちがいはありません。");
    draw();
  });
  el(root, "hint").addEventListener("click", () => {
    const bad = mistakes();
    if (bad.length) {
      wrong = new Set(bad);
      hint = null;
      say("先に、赤いところを直しましょう。");
      return draw();
    }
    if (hint) {
      // Second press: fill it in.
      const { cell, value } = hint;
      cursor = cell;
      remember();
      if (game.kind === "mine" && value === 0) return openAll([cell]);
      if (game.kind === "rect") state = state.map((now, other) => (solution[other] === value ? value : now));
      else put(cell, value);
      return settle(`「${game.label(value)}」を入れました。`);
    }
    hint = findHint(game.model(p, state), state);
    if (!hint) {
      const cell = state.findIndex((value) => value < 0);
      hint = { cell, value: solution[cell]!, why: "", area: [cell], trial: true };
    }
    say(
      hint.trial
        ? "光っているマスに注目。「もしこうなら」と試すと、片方はすぐ行きづまります。もう一度押すと答えが入ります。"
        : `「${hint.why}」に注目すると、決まるところがあります。もう一度押すと答えが入ります。`,
    );
    draw();
  });
  el(root, "reset").addEventListener("click", () => {
    if (past.length === 0 && !kept) return;
    // Undo brings the board back, so no question is asked first.
    remember();
    state = startState(game, p);
    notes = solution.map(() => 0);
    settle("最初にもどしました。「もどす」で取り消せます。");
  });

  draw();
  return () => window.clearTimeout(press);
}
export const levelName = (at: number) => `${LEVELS[Math.floor(at / PER_LEVEL)] ?? ""} ${(at % PER_LEVEL) + 1}`;
