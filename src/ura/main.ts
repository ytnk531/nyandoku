import "./ura.css";
import type { Game, Puzzle } from "./base.ts";
import { gameById, GAMES, GROUPS, LEVELS, PER_LEVEL } from "./games.ts";
import { openGuide } from "./guides.ts";
import { levelName, playBoard } from "./play.ts";
import { doneCount, isDone, markSeen, readShelf } from "./store.ts";

/**
 * ねこの裏口 (/ura.html): 30 kinds of logic puzzles behind にゃんどく, reached only through the paw
 * at the foot of its settings. Its own page and script, so にゃんどく loads nothing extra.
 * Addresses: #/ (all rooms), #/<game>, #/<game>/<1–30>.
 */
const packs = import.meta.glob<{ default: Puzzle[] }>("./packs/*.json");
const root = document.getElementById("ura")!;
const TOTAL = LEVELS.length * PER_LEVEL;
let leave = () => {};

const icon = (game: Game) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${game.icon}</svg>`;
const ARROW = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>`;
const header = (title: string, note: string, back: string, guide = false) =>
  `<header class="bar"><button type="button" class="back" data-back="${back}" data-testid="ura-back" aria-label="もどる">${ARROW}</button><h1 tabindex="-1">${title}${note ? `<small>${note}</small>` : ""}</h1>${guide ? `<button type="button" class="how" data-guide data-testid="ura-guide-open">遊び方</button>` : ""}</header>`;

function home() {
  const shelf = readShelf();
  const lit = GAMES.reduce((sum, game) => sum + doneCount(shelf, game.id), 0);
  document.title = "ねこの裏口";
  root.innerHTML = `
    <header class="roof">
      <a class="back" href="/" data-leave data-testid="ura-leave" aria-label="にゃんどくへもどる">${ARROW}</a>
      <img src="/cats/cat-sleep-128.webp" alt="" width="72" height="72" />
      <h1 tabindex="-1">ねこの裏口</h1>
      <p>30の部屋に、30種類のロジックパズル。どの問題も答えは1つで、勘に頼らず解けます。</p>
      ${lit ? `<p class="lit" data-digits="shipped">${lit}問ぶんのあかりがついています</p>` : ""}
    </header>
    <div class="house">
      ${GROUPS.map(
        (group) => `<section><h2>${group.name}</h2><ul class="windows">${GAMES.filter((game) => game.group === group.id)
          .map((game) => {
            const done = doneCount(shelf, game.id);
            return `<li><a href="#/${game.id}" data-testid="ura-room-${game.id}"><span class="pane l${done === 0 ? 0 : done < 10 ? 1 : done < TOTAL ? 2 : 3}">${icon(game)}</span><span class="name">${game.name}</span><span class="tally" data-digits="2">${done ? `${done}/${TOTAL}` : "<span class='sr'>まだ0問</span>"}</span></a></li>`;
          })
          .join("")}</ul></section>`,
      ).join("")}
    </div>
    <footer><a href="/" data-leave>にゃんどくへもどる</a><p>音と振動は、にゃんどくの設定のとおりに出ます。<br>お絵かきロジックの絵は Lucide Icons（ISC License）から作りました。</p></footer>`;
}

function room(game: Game) {
  const shelf = readShelf();
  document.title = `${game.name} | ねこの裏口`;
  root.innerHTML = `
    ${header(game.name, "", "#/", true)}
    <div class="room">
      <div class="sign"><span class="pane l2">${icon(game)}</span><p>${game.lead}</p></div>
      ${LEVELS.map(
        (level, index) => `<section><h2>${level}</h2><ol class="numbers">${Array.from({ length: PER_LEVEL }, (_, at) => {
          const n = index * PER_LEVEL + at;
          const done = isDone(shelf, game.id, n);
          const half = !done && shelf.boards[`${game.id}-${n}`];
          return `<li><a href="#/${game.id}/${n + 1}" class="${done ? "done" : half ? "half" : ""}" data-digits="shipped" aria-label="${level} ${at + 1}${done ? " 解けた" : half ? " とちゅう" : ""}">${at + 1}</a></li>`;
        }).join("")}</ol></section>`,
      ).join("")}
    </div>`;
}

async function play(game: Game, at: number) {
  document.title = `${game.name} ${levelName(at)} | ねこの裏口`;
  root.innerHTML = `${header(game.name, levelName(at), `#/${game.id}`, true)}<div class="play"><div class="stage" data-at="stage"><p class="say">よみこみ中</p></div></div>`;
  const stage = root.querySelector<HTMLElement>('[data-at="stage"]')!;
  const here = location.hash;
  try {
    const pack = (await packs[`./packs/${game.id}.json`]!()).default;
    if (location.hash !== here || !stage.isConnected) return;
    leave = playBoard(stage, game, pack[at]!, at, { next: at + 1 < TOTAL ? () => go(`#/${game.id}/${at + 2}`, true) : null, list: () => up(`#/${game.id}`) });
    // The first time in a game, how to play comes first.
    // Mines were first played the other way around (tap for a flag), so everyone sees theirs once more.
    const seen = game.kind === "mine" ? `${game.id}-2` : game.id;
    if (!readShelf().seen[seen]) {
      markSeen(seen);
      openGuide(stage, game);
    }
  } catch (error) {
    console.error(error);
    if (!stage.isConnected) return;
    stage.innerHTML = `<p class="say">問題を読みこめませんでした。電波を確かめて、もう一度開いてください。</p><button type="button" class="main">もう一度</button>`;
    stage.querySelector("button")!.addEventListener("click", () => location.reload());
  }
}

// Every address change is one step of the browser's back button. `up` is how many steps back the
// parent screen is, so the on-screen arrow skips over boards played in a row. `door`: にゃんどく
// is right behind this entry.
type Trail = { up?: number; door?: boolean };
let pending: number | null = null;
function go(hash: string, sibling = false) {
  const up = (history.state as Trail | null)?.up;
  pending = sibling ? (up ? up + 1 : null) : 1;
  location.hash = hash;
}
function up(parent: string) {
  const steps = (history.state as Trail | null)?.up;
  if (steps) return history.go(-steps);
  // An address typed by hand has no parent behind it. Take this entry's place: a new one on top
  // would have this screen behind it, and the next arrow would come back here for ever.
  history.replaceState(null, "", parent);
  show(true);
}
/** Back to にゃんどく: the page we came from when it is right behind, so its own back still works. */
function out() {
  if ((history.state as Trail | null)?.door) history.back();
  else location.replace("/");
}
/** A page opened by its address (a link, a saved tab) gets the screens above it put behind it. */
function seed() {
  const state = history.state as Trail | null;
  if (state?.up || state?.door) return;
  const [, id, number] = location.hash.split("/");
  if (!gameById(id)) {
    const from = document.referrer ? new URL(document.referrer) : null;
    if (from?.origin === location.origin && from.pathname === "/") history.replaceState({ door: true } satisfies Trail, "");
    return;
  }
  const here = location.hash;
  history.replaceState(null, "", "#/");
  if (number) history.pushState({ up: 1 } satisfies Trail, "", `#/${id}`);
  history.pushState({ up: 1 } satisfies Trail, "", here);
}
root.addEventListener("click", (event) => {
  const target = event.target as HTMLElement;
  const back = target.closest<HTMLElement>("[data-back]");
  if (back) return up(back.dataset.back!);
  if (target.closest("[data-leave]") && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
    event.preventDefault();
    return out();
  }
  if (target.closest("[data-guide]")) {
    const game = gameById(location.hash.split("/")[1]);
    if (game) openGuide(root, game);
    return;
  }
  const link = target.closest<HTMLAnchorElement>('a[href^="#/"]');
  if (link && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
    event.preventDefault();
    go(link.getAttribute("href")!);
  }
});

function show(moved: boolean) {
  leave();
  leave = () => {};
  document.querySelector<HTMLDialogElement>("dialog.guide[open]")?.close();
  if (pending !== null) history.replaceState({ up: pending } satisfies Trail, "");
  pending = null;
  const [, id, number] = location.hash.split("/");
  const game = gameById(id);
  const at = Number(number) - 1;
  if (!game) home();
  else if (Number.isInteger(at) && at >= 0 && at < TOTAL) void play(game, at);
  else room(game);
  if (!moved) return;
  root.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", () => show(true));
// Another tab cleared something: light its window here too.
window.addEventListener("storage", () => {
  if (location.hash.split("/").length < 3) show(false);
});
seed();
show(false);
