import { type Game, type Puzzle, solutionOf, U } from "./base.ts";
import { type Hint, findHint } from "./engine.ts";
import { boxOf, makeDrawer, spotShape } from "./draw.ts";
import { cheer, play, readSwitches, wake } from "./feel.ts";
import { LEVELS, PER_LEVEL } from "./games.ts";
import { bridgeHand, cycleHand, type Desk, edgeHand, type Hand, mateOf, mineHand, type MineWay, pathHand, penHand, placeHand, rectHand, type Road } from "./hands.ts";
import { type Reading, readBoard, watched } from "./read.ts";
import { centers, isSolved, lockedCells, startState } from "./state.ts";
import { dropBoard, keepBoard, keepMineWay, loadBoard, markDone, readShelf } from "./store.ts";

const el = <T extends HTMLElement = HTMLElement>(root: ParentNode, name: string) => root.querySelector<T>(`[data-at="${name}"]`)!;
const TOOLS = {
  undo: ["戻す", '<path d="M8 5L4 9l4 4"/><path d="M4 9h9a6 6 0 010 12h-3"/>'],
  redo: ["進む", '<path d="M16 5l4 4-4 4"/><path d="M20 9h-9a6 6 0 000 12h3"/>'],
  memo: ["メモ", '<path d="M4 20l1-5L16 4l4 4L9 19z"/><path d="M13.500 6.500l4 4"/>'],
  hint: ["ヒント", '<path d="M9 17.500a6.500 6.500 0 116 0V19H9z"/><path d="M10 22h4"/>'],
  reset: ["リセット", '<path d="M5 12a7 7 0 107-7H7"/><path d="M10 2L7 5l3 3"/>'],
} as const;
const tool = (name: keyof typeof TOOLS) =>
  `<button type="button" class="tool" data-at="${name}" data-testid="ura-${name}"${name === "memo" ? ' aria-pressed="false"' : ""}><svg viewBox="0 0 24 24" aria-hidden="true">${TOOLS[name][1]}</svg>${TOOLS[name][0]}</button>`;
const clock = (ms: number) => {
  const all = Math.max(1, Math.round(ms / 1000));
  return all < 60 ? `${all}秒` : `${Math.floor(all / 60)}分${all % 60}秒`;
};
/** What the keyboard does, for screen readers. */
const KEYS: Record<Game["kind"], string> = {
  pad: "数字キーで入れます",
  mine: "Enter でひらき、F で旗を立てます",
  place: "Enter で×、すばやく2回か C で置きます",
  pen: "Enter で選んだペンをぬり、X でペンを替えます",
  cycle: "Enter で切りかえます",
  path: "Enter で次の数字を置き、C で消します",
  edge: "Enter で線、×、なしを切りかえます",
  bridge: "Enter で橋を1本、2本、なしに切りかえます",
  rect: "Enter で2つの角を決めて囲みます",
};

/** The two ways to play mines, and what each does. */
const WAYS: [MineWay, string, string][] = [
  ["tap", "タップで操作", "タップでひらき、すばやく2回タップすると旗を立てます。"],
  ["slide", "すべらせて操作", "マスを押したまま、左へすべらせるとひらき、右へすべらせると旗を立てます。"],
];

type Exits = { next: (() => void) | null; list: () => void };

/** Draws one board into `root` and runs it. Returns a function that lets go of its listeners. */
export function playBoard(root: HTMLElement, game: Game, p: Puzzle, at: number, exits: Exits): () => void {
  readSwitches();
  const solution = solutionOf(game, p);
  const locked = lockedCells(game, p, solution.length);
  const given = locked.map((fixed, cell) => fixed && p.g?.[cell] === "1");
  const spots = centers(game, p);
  const values = game.values(p);
  const pad = game.kind === "pad";
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const kept = loadBoard(game.id, at, solution.length);
  let state = kept?.state ?? startState(game, p);
  // A saved board never overrides what is printed on it.
  for (const [cell, fixed] of locked.entries()) if (fixed) state[cell] = solution[cell]!;
  let notes = kept?.notes ?? solution.map(() => 0);
  let spent = kept?.spent ?? 0;
  let misses = kept?.misses ?? 0;
  let since = document.hidden ? 0 : performance.now();
  type Step = { state: number[]; notes: number[] };
  const past: Step[] = [];
  let future: Step[] = [];
  let cursor = Math.max(0, locked.indexOf(false));
  let showCursor = pad;
  let memo = false;
  let mineWay = readShelf().mine;
  let pen = game.pens?.[0]?.[0] ?? 1;
  let finished = false;
  let hint: (Hint & { stage: number }) | null = null;
  let wrong = new Set<number>();
  let ghost = "";
  let late = -1;
  let timers: number[] = [];
  const road: Road = { next: 0, up: true };
  if (game.kind === "path") road.next = solution.map((_, index) => index + 1).find((value) => !state.includes(value)) ?? 0;

  const box = boxOf(game, p);
  const noted = pad || game.id === "abc";
  const controls = pad
    ? `<div class="keys" data-at="keys">${values.map((value) => `<button type="button" data-value="${value}"><b>${game.label(value)}</b><i></i></button>`).join("")}<button type="button" data-value="-1" aria-label="消す"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11v12H9l-6-6z"/><path d="M12.500 9.500l5 5M17.500 9.500l-5 5"/></svg></button></div>`
    : game.pens
      ? `<div class="pens ${game.id === "abc" ? "letters" : ""}" data-at="pens" role="group" aria-label="ペン">${game.pens.map(([value, name]) => `<button type="button" data-pen="${value}" aria-pressed="${value === pen}"><svg viewBox="-2 -2 ${U + 4} ${U + 4}" aria-hidden="true"><rect class="sheet" width="${U}" height="${U}" rx="7"/>${penIcon(value)}</svg>${name}</button>`).join("")}</div>`
      : game.kind === "path"
        ? `<div class="road" data-at="road"><button type="button" data-step="-1" aria-label="小さい数字にする"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button><p>次に置く数字<b data-at="next-number" data-digits="2"></b></p><button type="button" data-step="1" aria-label="大きい数字にする"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button></div>`
        : game.kind === "mine"
          ? `<div class="ways" data-at="ways" role="group" aria-label="操作のしかた">${WAYS.map(([id, name]) => `<button type="button" data-way="${id}" data-testid="ura-way-${id}">${name}</button>`).join("")}</div>`
          : "";
  // A pen shows the mark it leaves, drawn as if on an empty board.
  function penIcon(value: number) {
    return game.mark(value, U / 2, U / 2, Math.max(0, locked.indexOf(false)), p, solution.map(() => -1));
  }

  root.innerHTML = `
    <div class="talk"><p data-at="say" data-testid="ura-say" role="status"></p>${game.tally ? `<p class="tally-now" data-at="tally" data-digits="2"></p>` : ""}</div>
    <div class="table" style="--ratio:${(box.w / box.h).toFixed(4)}">
      <svg data-at="board" data-testid="ura-board" class="board k-${game.kind} g-${game.id}" viewBox="${box.x} ${box.y} ${box.w} ${box.h}" role="application" tabindex="0"
        aria-label="${game.name}の盤。矢印キーで動き、${KEYS[game.kind]}"></svg>
      ${game.kind === "mine" ? `<div class="choice" data-at="choice" data-layout-layer hidden><button type="button" data-pick="open">ひらく</button><button type="button" data-pick="flag">旗</button></div>` : ""}
    </div>
    <div data-at="controls" class="controls">
      ${controls}
      <div class="tools">${tool("undo")}${tool("redo")}${noted ? tool("memo") : ""}${tool("hint")}${tool("reset")}</div>
    </div>
    <div data-at="after" hidden></div>
    <dialog class="ask" data-at="ask" aria-labelledby="ask-title"><h2 id="ask-title">盤を最初の状態に戻しますか？</h2><p>置いたものとメモが、ぜんぶ消えます。</p><div><button type="button" data-at="ask-no">やめる</button><button type="button" class="main" data-at="ask-yes" data-testid="ura-reset-yes">リセットする</button></div></dialog>`;
  const board = root.querySelector<SVGSVGElement>("svg.board")!;
  const render = makeDrawer(board, game, p, given, locked);
  const sparks = board.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "g"));

  /** A message, or the goal of the game when there is nothing to say. */
  const say = (line: string, tone = "") => {
    const at = el(root, "say");
    at.textContent = line || game.lead;
    at.dataset.tone = tone;
  };
  // Only mines need new rules as the board opens.
  let model = game.model(p, state);
  let cons = watched(game, p, model);
  const read = (): Reading => {
    if (game.kind === "mine") {
      model = game.model(p, state);
      cons = watched(game, p, model);
    }
    return readBoard(game, p, state, locked, model, cons);
  };
  let reading = read();
  /** What was finished before the step now being made. */
  let met = reading.met;
  /** Cells that share a line or area with each cell: lit softly in the number games. */
  const peers = solution.map((_, cell) => (pad ? new Set(cons.filter((con) => con.unique && con.v.includes(cell)).flatMap((con) => con.v)) : new Set<number>()));

  function draw() {
    const shades: [number, string][] = [];
    if (!finished) {
      if (hint) for (const cell of hint.area) if (cell < state.length) shades.push([cell, "look"]);
      if (pad && showCursor && !hint) {
        const twin = state[cursor]!;
        for (const cell of state.keys()) {
          if (p.b?.[cell] === "#") continue;
          if (twin >= 0 && state[cell] === twin) shades.push([cell, "twin"]);
          else if (peers[cursor]!.has(cell)) shades.push([cell, "peer"]);
        }
      }
      if (game.kind === "path" && road.next) for (const cell of reach()) shades.push([cell, "peer"]);
    }
    const front =
      ghost +
      [...wrong].map((cell) => spotShape(game, spots[cell]!, "wrong")).join("") +
      (hint && hint.stage > 1 && !finished ? spotShape(game, spots[hint.cell]!, "target") : "") +
      (showCursor && !finished ? spotShape(game, spots[cursor]!, "cursor") : "");
    render({ state, notes, reading, shades, front, late });
    late = -1;
    for (const name of ["undo", "redo"] as const) el(root, name).setAttribute("aria-disabled", String((name === "undo" ? past : future).length === 0));
    if (game.tally) el(root, "tally").textContent = game.tally(p, state);
    if (pad) drawKeys();
    if (game.kind === "path") el(root, "next-number").textContent = road.next ? String(road.next) : "—";
  }
  /** Blank cells the next number could go to: beside the number before or after it. */
  function reach(): number[] {
    const from = state.indexOf(road.up ? road.next - 1 : road.next + 1);
    if (from < 0) return [];
    return [from - p.w, from + p.w, from % p.w ? from - 1 : -1, (from + 1) % p.w ? from + 1 : -1].filter((cell) => cell >= 0 && cell < state.length && state[cell]! < 0);
  }
  /** How many of each digit are still to come; a used-up digit steps back. */
  function drawKeys() {
    for (const key of root.querySelectorAll<HTMLButtonElement>("[data-value]")) {
      const value = Number(key.dataset.value);
      if (value < 0) continue;
      const left = solution.filter((now) => now === value).length - state.filter((now) => now === value).length;
      const countable = game.id !== "tashizan";
      key.querySelector("i")!.textContent = countable && !memo ? (left > 0 ? `あと${left}` : left === 0 ? "" : "多い") : "";
      key.classList.toggle("spent", countable && left <= 0);
      key.classList.toggle("small", memo);
      key.classList.toggle("noted", memo && (notes[cursor]! & (1 << value)) !== 0);
    }
  }

  // Undo.
  function begin() {
    past.push({ state: [...state], notes: [...notes] });
    if (past.length > 300) past.shift();
    future = [];
    hint = null;
    wrong = new Set();
    met = reading.met;
  }
  function retract() {
    const step = past.pop();
    if (step) ({ state, notes } = step);
  }
  const elapsed = () => spent + (since ? performance.now() - since : 0);
  const save = () => keepBoard(game.id, at, { state, notes, spent: elapsed(), misses });

  function settle(line = "") {
    ghost = "";
    const before = past.at(-1);
    // A gesture that changed nothing is not a step.
    if (before && before.state.every((value, cell) => value === state[cell]) && before.notes.every((mask, cell) => mask === notes[cell])) past.pop();
    reading = read();
    const last = before ? state.findIndex((value, cell) => value !== before.state[cell]) : -1;
    if (isSolved(game, solution, state)) return finish(last);
    const flaw = line || reading.flaw;
    say(flaw || full(), flaw && !line ? "bad" : "");
    save();
    draw();
    // A clue inside the board (key "m…") is met too often to cheer for each one.
    const done = [...reading.met].filter(([key]) => !met.has(key) && !key.startsWith("m"));
    if (done.length && last >= 0) {
      shine(new Set(done.flatMap(([, cells]) => cells.filter((cell) => cell < state.length))), last);
      play("line");
    }
  }
  const full = () => (state.every((value) => value >= 0) && !finished && game.kind !== "mine" ? "ぜんぶうまりましたが、どこかが違います。「ヒント」で赤くなります。" : "");
  /** A light runs over a finished line or area, from the cell just filled. */
  function shine(cells: Set<number>, from: number) {
    if (calm) return;
    const [fx, fy] = spots[from]!;
    sparks.innerHTML = [...cells].map((cell) => spotShape(game, spots[cell]!, "shine").replace("/>", ` style="animation-delay:${Math.round((Math.hypot(spots[cell]![0] - fx, spots[cell]![1] - fy) / U) * 45)}ms"/>`)).join("");
    timers.push(window.setTimeout(() => (sparks.innerHTML = ""), 1100));
  }
  function shake() {
    board.classList.remove("shake");
    void board.getBoundingClientRect();
    board.classList.add("shake");
  }

  function finish(from: number) {
    finished = true;
    spent = elapsed();
    since = 0;
    markDone(game.id, at);
    if (game.kind === "mine") state = solution.map((value, cell) => (state[cell] === 2 ? 2 : value));
    hint = null;
    wrong = new Set();
    showCursor = false;
    reading = { ...read(), ruled: new Set(), bad: new Set() };
    draw();
    say(p.t ? `絵は「${p.t}」でした！` : "ぜんぶ合っています！");
    el(root, "controls").inert = true;
    board.classList.add("solved");
    // The marks hop one after another, away from the last move, each with a rising note.
    const [fx, fy] = spots[Math.max(0, from)]!;
    const marks = [...board.querySelectorAll<SVGGElement>('[data-layer="marks"] > g')].map((mark, cell) => ({ mark, far: Math.hypot(spots[cell]![0] - fx, spots[cell]![1] - fy) / U }));
    const steps = 9;
    const most = Math.max(...marks.map(({ far }) => far), 1);
    if (!calm) for (const { mark, far } of marks) {
      mark.style.animationDelay = `${Math.round((far / most) * steps * 75)}ms`;
      mark.classList.remove("fresh", "late");
      mark.classList.add("hop");
    }
    cheer(calm ? 1 : steps, 75);
    timers.push(window.setTimeout(result, calm ? 300 : steps * 75 + 500));
  }
  function result() {
    el(root, "controls").hidden = true;
    const after = el(root, "after");
    after.hidden = false;
    after.innerHTML = `<div class="cleared" data-testid="ura-cleared">
      <img src="/cats/cat-smile-128.webp" alt="" width="84" height="84" />
      <div><p class="cleared-line">${p.t ? `「${p.t}」が完成！` : "クリア！"}</p><p>${levelName(at)}<span data-digits="shipped">　${clock(spent)}</span>${game.kind === "mine" ? `<br>${misses ? `地雷をふんだ回数 ${misses}回` : "地雷を1つもふまずにクリア"}` : ""}</p></div>
      <div class="exits"><button type="button" data-at="list" data-testid="ura-list">一覧</button><button type="button" data-at="again" data-testid="ura-again">もう一度</button>${exits.next ? `<button type="button" class="main" data-at="next" data-testid="ura-next">次へ</button>` : ""}</div>
    </div>`;
    el(root, "list").addEventListener("click", exits.list);
    el(root, "again").addEventListener("click", restart);
    if (exits.next) el(root, "next").addEventListener("click", exits.next);
    el(root, exits.next ? "next" : "list").focus({ preventScroll: true });
    after.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
  }
  function restart() {
    dropBoard(game.id, at);
    exitsAgain();
  }
  function exitsAgain() {
    stop();
    stop = playBoard(root, game, p, at, exits);
  }

  const sound: Desk["sound"] = (name, pitch) => play(name, pitch);
  const desk: Desk = {
    game, p, box, svg: board, locked, solution,
    state: () => state,
    begin, retract,
    draw: () => {
      reading = read();
      draw();
    },
    settle, say, sound, shake,
    ghost: (html) => {
      ghost = html;
      if (html || !finished) draw();
    },
    late: (cell) => {
      late = cell;
    },
    miss: () => {
      misses += 1;
    },
    over: () => finished,
  };

  // Numbers: a cell, then a key.
  const partners = (cell: number) => cons.filter((con) => con.unique && con.v.includes(cell)).flatMap((con) => con.v);
  function enter(value: number) {
    if (finished) return;
    showCursor = true;
    if (locked[cursor]) {
      if (value >= 0) say("はじめから入っている数字は、変えられません。");
      return draw();
    }
    begin();
    if (memo && value >= 0) {
      if (state[cursor]! >= 0) state[cursor] = -1;
      notes[cursor]! ^= 1 << value;
      play("mark");
    } else if (value < 0 || state[cursor] === value) {
      if (value < 0 && state[cursor]! < 0) notes[cursor] = 0;
      state[cursor] = -1;
      play("erase");
    } else {
      state[cursor] = value;
      // The digit is used here now, so its small notes nearby go too.
      for (const cell of partners(cursor)) notes[cell]! &= ~(1 << value);
      play("put", value);
    }
    settle();
  }
  function toggleNote(cell: number, value: number) {
    begin();
    if (state[cell]! >= 0) state[cell] = -1;
    notes[cell]! ^= 1 << value;
    play("mark");
    settle();
  }
  const padHand: Hand = {
    down(x, y) {
      const cell = Math.floor(y / U) * p.w + Math.floor(x / U);
      if (x < 0 || y < 0 || x >= p.w * U || y >= p.h * U || p.b?.[cell] === "#") return;
      cursor = cell;
      showCursor = true;
      hint = null;
      wrong = new Set();
      draw();
    },
  };
  const hand: Hand = {
    pad: () => padHand,
    mine: () => mineHand(desk, () => mineWay, el(root, "choice")),
    place: () => placeHand(desk),
    pen: () => penHand(desk, () => pen, () => memo, toggleNote),
    cycle: () => cycleHand(desk),
    path: () => pathHand(desk, road),
    edge: () => edgeHand(desk),
    bridge: () => bridgeHand(desk),
    rect: () => rectHand(desk),
  }[game.kind]();

  // Pointer.
  let held = -1;
  const place = (event: PointerEvent): [number, number] => {
    const rect = board.getBoundingClientRect();
    return [box.x + ((event.clientX - rect.left) / rect.width) * box.w, box.y + ((event.clientY - rect.top) / rect.height) * box.h];
  };
  board.addEventListener("pointerdown", (event) => {
    wake();
    if (finished || held >= 0 || (event.pointerType === "mouse" && event.button !== 0 && !(event.button === 2 && game.kind === "pen"))) return;
    held = event.pointerId;
    board.setPointerCapture(event.pointerId);
    if (!pad) showCursor = false;
    if (el(root, "say").dataset.tone !== "bad" && !hint) say("");
    hand.down?.(...place(event), event);
  });
  board.addEventListener("pointermove", (event) => {
    if (event.pointerId !== held) return;
    if (pad) return hand.down?.(...place(event), event);
    for (const each of event.getCoalescedEvents?.() ?? []) hand.move?.(...place(each));
    hand.move?.(...place(event));
  });
  const onUp = (event: PointerEvent) => {
    if (event.pointerId !== held) return;
    held = -1;
    hand.up?.(event.type === "pointercancel");
  };
  board.addEventListener("pointerup", onUp);
  board.addEventListener("pointercancel", onUp);
  board.addEventListener("contextmenu", (event) => event.preventDefault());

  // Keyboard.
  function describe() {
    const where = game.kind === "edge" || game.kind === "bridge" ? `線${cursor + 1}` : `${Math.floor(cursor / p.w) + 1}行目、${(cursor % p.w) + 1}列目`;
    const value = state[cursor]!;
    say(`${where}：${value < 0 ? "空き" : value === 2 && game.kind === "mine" ? "地雷" : game.kind === "mine" ? (value ? "旗" : "ひらいたマス") : game.label(value)}${locked[cursor] ? "（変えられません）" : ""}`);
  }
  let lastPress = { cell: -1, at: 0 };
  const keyValue = (key: string) => (/^[1-9]$/.test(key) ? Number(key) : -9);
  board.addEventListener("keydown", (event) => {
    if (finished || event.altKey) return;
    wake();
    if (event.ctrlKey || event.metaKey) {
      if (event.key.toLowerCase() !== "z" && event.key.toLowerCase() !== "y") return;
      event.preventDefault();
      if (event.shiftKey || event.key.toLowerCase() === "y") travel(future, past);
      else travel(past, future);
      return;
    }
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (step) {
      showCursor = true;
      const [x, y] = spots[cursor]!;
      let least = Number.POSITIVE_INFINITY;
      let best = cursor;
      for (const [index, [cx, cy]] of spots.entries()) {
        const along = (cx - x) * step[0]! + (cy - y) * step[1]!;
        const aside = Math.abs((cx - x) * step[1]!) + Math.abs((cy - y) * step[0]!);
        if (along <= 0 || along + aside * 3 >= least) continue;
        least = along + aside * 3;
        best = index;
      }
      cursor = best;
      draw();
      describe();
    } else if (pad && values.includes(keyValue(event.key))) enter(keyValue(event.key));
    else if (pad && (event.key === "Backspace" || event.key === "Delete")) enter(-1);
    else if (game.pens && event.key.toLowerCase() === "x") {
      const order = game.pens.map(([value]) => value);
      choosePen(order[(order.indexOf(pen) + 1) % order.length]!);
    } else if (!pad && (event.key === "Enter" || event.key === " " || event.key.toLowerCase() === "c" || (game.kind === "mine" && event.key.toLowerCase() === "f"))) {
      event.preventDefault();
      if (event.repeat) return;
      showCursor = true;
      const now = performance.now();
      const main = event.key !== "Enter" && event.key !== " ";
      const before = state[cursor];
      const twice = !main && lastPress.cell === cursor && now - lastPress.at < 300;
      lastPress = { cell: cursor, at: now };
      hand.press?.(cursor, main);
      if (!finished && !twice && game.kind !== "rect" && !reading.flaw && !(game.kind === "mine" && (before === 0 || state[cursor] === 2))) describe();
    } else return;
    event.preventDefault();
  });

  // Buttons.
  root.querySelector('[data-at="keys"]')?.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-value]");
    wake();
    if (button) enter(Number(button.dataset.value));
  });
  function choosePen(value: number) {
    pen = value;
    for (const button of root.querySelectorAll<HTMLElement>("[data-pen]")) button.setAttribute("aria-pressed", String(Number(button.dataset.pen) === value));
  }
  root.querySelector('[data-at="pens"]')?.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-pen]");
    if (button) choosePen(Number(button.dataset.pen));
  });
  const showWay = () => {
    for (const button of root.querySelectorAll<HTMLElement>("[data-way]")) button.setAttribute("aria-pressed", String(button.dataset.way === mineWay));
  };
  showWay();
  root.querySelector('[data-at="ways"]')?.addEventListener("click", (event) => {
    const picked = WAYS.find(([id]) => id === (event.target as HTMLElement).closest<HTMLElement>("[data-way]")?.dataset.way);
    if (!picked || finished) return;
    hand.rest?.(false);
    mineWay = picked[0];
    keepMineWay(mineWay);
    showWay();
    say(picked[2]);
  });
  root.querySelector('[data-at="road"]')?.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-step]");
    if (!button || finished) return;
    const dir = Number(button.dataset.step);
    road.up = dir > 0;
    for (let value = road.next + dir; value >= 1 && value <= solution.length; value += dir) {
      if (state.includes(value)) continue;
      road.next = value;
      break;
    }
    draw();
  });
  if (noted)
    el(root, "memo").addEventListener("click", () => {
      memo = !memo;
      el(root, "memo").setAttribute("aria-pressed", String(memo));
      el(root, "controls").classList.toggle("noting", memo);
      say(memo ? "メモ中です。候補を小さく書いておけます。" : "");
      draw();
    });
  function travel(from: Step[], to: Step[]) {
    const step = from.pop();
    if (!step || finished) return;
    to.push({ state: [...state], notes: [...notes] });
    ({ state, notes } = step);
    hint = null;
    wrong = new Set();
    reading = read();
    if (game.kind === "path") road.next = solution.map((_, index) => index + 1).find((value) => !state.includes(value)) ?? 0;
    play("erase");
    say(reading.flaw, reading.flaw ? "bad" : "");
    save();
    draw();
  }
  el(root, "undo").addEventListener("click", () => {
    // A tap that has not opened its cell yet is the step to take back.
    if (!hand.rest?.(false)) travel(past, future);
  });
  el(root, "redo").addEventListener("click", () => {
    hand.rest?.(false);
    travel(future, past);
  });
  const right = (cell: number) => state[cell]! < 0 || state[cell] === solution[cell] || (game.kind === "mine" && state[cell] === 2);
  el(root, "hint").addEventListener("click", () => {
    wake();
    hand.rest?.(true);
    if (finished) return;
    const bad = [...state.keys()].filter((cell) => !right(cell));
    ghost = "";
    if (bad.length) {
      wrong = new Set(bad);
      hint = null;
      play("no");
      say(game.kind === "mine" ? `旗が${bad.length}つ、違うところに立っています。赤いところを直しましょう。` : `${bad.length}か所、違っています。赤いところを直しましょう。`, "bad");
      return draw();
    }
    // First where to look and why, then which cell, then the answer itself.
    if (hint?.stage === 1) {
      hint.stage = 2;
      const name = game.kind === "mine" ? (hint.value ? "地雷" : "安全") : `「${game.label(hint.value)}」`;
      say(game.kind === "rect" ? "この四角は、置き方が1つに決まります。もう一度押すと囲みます。" : `光っているところは${name}に決まります。もう一度押すと入ります。`);
      return draw();
    }
    if (hint) {
      const { cell, value } = hint;
      cursor = cell;
      begin();
      if (game.kind === "mine" && value === 0) {
        hand.press!(cell, false);
        return;
      }
      if (game.kind === "rect") for (const [other, id] of solution.entries()) {
        if (id === value) state[other] = value;
      } else {
        state[cell] = value;
        if (game.id === "jishaku") state[mateOf(p, cell)] = value > 0 ? 3 - value : value;
        if (noted) for (const other of partners(cell)) notes[other]! &= ~(1 << value);
      }
      if (game.kind === "path") road.next = solution.map((_, index) => index + 1).find((next) => !state.includes(next)) ?? 0;
      play("put");
      return settle();
    }
    // A blank with a faint × is settled already: pointing at it would teach nothing.
    const known = reading.full.map((value) => (game.kind === "mine" && value === 2 ? 1 : value));
    const found = findHint(model, known);
    const cell = known.findIndex((value) => value < 0);
    hint = { ...(found ?? { cell, value: solution[cell]!, why: "", area: [cell], trial: true }), stage: 1 };
    if (hint.trial) {
      hint.stage = 2;
      say(`光っているところを、まず${game.kind === "mine" ? (hint.value ? "「安全」" : "「地雷」") : game.kind === "rect" ? "ほかの囲み方" : `「${game.label(hint.value)}」以外`}と考えてみてください。すぐに合わなくなります。`);
    } else say(`明るいところに注目。${hint.why}`);
    draw();
  });
  const ask = el<HTMLDialogElement>(root, "ask");
  el(root, "reset").addEventListener("click", () => {
    hand.rest?.(false);
    if (!finished && startState(game, p).some((value, cell) => value !== state[cell] || notes[cell])) ask.showModal();
  });
  el(root, "ask-no").addEventListener("click", () => ask.close());
  el(root, "ask-yes").addEventListener("click", () => {
    ask.close();
    restart();
  });
  ask.addEventListener("click", (event) => {
    if (event.target === ask) ask.close();
  });

  // Time counts only while the page is looked at.
  const onSight = () => {
    if (finished) return;
    if (document.hidden) {
      spent = elapsed();
      since = 0;
      if (past.length) save();
    } else since = performance.now();
  };
  document.addEventListener("visibilitychange", onSight);
  let stop = () => {
    hand.rest?.(false);
    for (const timer of timers) window.clearTimeout(timer);
    timers = [];
    document.removeEventListener("visibilitychange", onSight);
  };
  say(reading.flaw, reading.flaw ? "bad" : "");
  draw();
  return () => stop();
}
export const levelName = (at: number) => `${LEVELS[Math.floor(at / PER_LEVEL)] ?? ""} ${(at % PER_LEVEL) + 1}`;
