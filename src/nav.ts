import { useEffect, useState } from "react";
import { isOpenSheet } from "./back-close.ts";
import { isChapter, type Chapter } from "./game/chapters.ts";

/**
 * The app has three screens, one under the other:
 *
 *   home ── levels/<chapter> ── play/<puzzle id>
 *     ├──── techniques (手筋集)
 *     ├──── ranking (ランキング)
 *     ├──── daily (今日の1問)
 *     └──── random (ランダム) ── random/<puzzle id>
 *
 * Each one has its own address in the URL hash, so the browser's and the phone's back
 * gesture move between them like the on-screen back button does, and a reload stays put.
 * Settings, the cat room and the rule guide are dialogs over whichever screen is open.
 */
export type Route = { name: "home" } | { name: "techniques" } | { name: "ranking" } | { name: "daily" } | { name: "random" } | { name: "levels"; chapter: Chapter } | { name: "play"; id: string } | { name: "randomPlay"; id: string };

/**
 * What each history entry remembers: its position among the app's entries (the first one the
 * app made is 0) and the screens behind it, each with the position of its entry. With that,
 * the app's back button steps back through real history to the screen it shows, so the
 * browser's back and forward walk the same screens as the app's own buttons.
 */
type Step = { route: Route; pos: number };
type EntryState = { nyandoku: 2; trail: Step[]; pos: number };

/** Level-list addresses from before the ladder, when the lists were per difficulty. */
const OLD_LISTS: Record<string, Chapter> = { normal: "intro", hard: "pair", ultra: "group" };
const EVENT = "nyandoku:route";

export const HOME: Route = { name: "home" };

/** A link cut mid-escape is not valid %-encoding: keep it as typed (it then finds no puzzle) rather than throw. */
function decodeOrRaw(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  if (parts[0] === "levels" && isChapter(parts[1])) return { name: "levels", chapter: parts[1] };
  if (parts[0] === "levels" && parts[1] && OLD_LISTS[parts[1]]) return { name: "levels", chapter: OLD_LISTS[parts[1]]! };
  if (parts[0] === "techniques") return { name: "techniques" };
  if (parts[0] === "ranking") return { name: "ranking" };
  if (parts[0] === "daily") return { name: "daily" };
  if (parts[0] === "random" && parts[1]) return { name: "randomPlay", id: decodeOrRaw(parts[1]) };
  if (parts[0] === "random") return { name: "random" };
  if (parts[0] === "play" && parts[1]) return { name: "play", id: decodeOrRaw(parts[1]) };
  return HOME;
}

export function routeHash(route: Route): string {
  if (route.name === "levels") return `#/levels/${route.chapter}`;
  if (route.name === "techniques") return "#/techniques";
  if (route.name === "ranking") return "#/ranking";
  if (route.name === "daily") return "#/daily";
  if (route.name === "random") return "#/random";
  if (route.name === "randomPlay") return `#/random/${encodeURIComponent(route.id)}`;
  if (route.name === "play") return `#/play/${encodeURIComponent(route.id)}`;
  return "#/";
}

export function sameRoute(a: Route | null, b: Route | null): boolean {
  if (!a || !b) return false;
  return routeHash(a) === routeHash(b);
}

/** The screen one level up. Home has none. */
export function parentOf(route: Route, chapterOf: (id: string) => Chapter | null): Route | null {
  if (route.name === "levels" || route.name === "techniques" || route.name === "ranking" || route.name === "daily" || route.name === "random") return HOME;
  if (route.name === "randomPlay") return { name: "random" };
  if (route.name === "play") {
    const chapter = chapterOf(route.id);
    return chapter ? { name: "levels", chapter } : HOME;
  }
  return null;
}

/**
 * Where the back button of `current` leads: the screen the player came from when there is
 * one (the continue button on home goes straight to a puzzle, so back returns home), and
 * otherwise the parent screen (a reload or a shared link has no earlier screen).
 */
export function backTarget(entryBack: Route | null, parent: Route | null): Route | null {
  return entryBack ?? parent;
}

function readState(): EntryState | null {
  const state = window.history.state as Partial<EntryState> | null;
  if (!state || state.nyandoku !== 2 || !Array.isArray(state.trail) || typeof state.pos !== "number") return null;
  return { nyandoku: 2, trail: state.trail, pos: state.pos };
}

function sheetToken(): string | undefined {
  return (window.history.state as { nyandokuSheet?: string } | null)?.nyandokuSheet;
}

export function currentRoute(): Route {
  return parseRoute(window.location.hash);
}

/**
 * The screen the back button of the current one leads to: the nearest one behind it that is
 * not a puzzle. Puzzles played one after another (次のレベル) each get an entry, so the
 * browser's back steps through them, while the screen's own back button goes up past them.
 */
export function entryBack(): Route | null {
  const trail = readState()?.trail ?? [];
  for (let i = trail.length - 1; i >= 0; i--) if (trail[i]!.route.name !== "play" && trail[i]!.route.name !== "randomPlay") return trail[i]!.route;
  return null;
}

let chapterLookup: (id: string) => Chapter | null = () => null;
/** Where the last change left us: the entry a history step moved away from. */
let last: { route: Route; state: EntryState } = { route: HOME, state: { nyandoku: 2, trail: [], pos: 0 } };
/** A screen to open once a step back through history lands (see `jumpThenPush`). */
let pending: { route: Route; timer: number } | null = null;
let installed = false;
/** A step back through history has been asked for and has not landed yet. */
let stepping = 0;

/** Step through history, once: a second ask before the first lands (React's strict mode runs effects twice) is dropped. */
function step(delta: number) {
  if (stepping > Date.now()) return;
  stepping = Date.now() + 1000;
  window.history.go(delta);
}

function remember() {
  const state = readState();
  if (state) last = { route: currentRoute(), state };
}

function announce() {
  remember();
  window.dispatchEvent(new Event(EVENT));
}

/** The screens above `route`, from home down to its parent. */
function ancestors(route: Route): Route[] {
  const chain: Route[] = [];
  for (let up = parentOf(route, chapterLookup); up; up = parentOf(up, chapterLookup)) chain.unshift(up);
  return chain;
}

function pushOnto(base: EntryState, baseRoute: Route, route: Route) {
  const state: EntryState = { nyandoku: 2, trail: [...base.trail, { route: baseRoute, pos: base.pos }], pos: base.pos + 1 };
  window.history.pushState(state, "", routeHash(route));
}

/**
 * Make the history match the screens before the first render. A link or a typed address
 * opens one entry deep in the app; the screens above it are put behind it, so back goes up
 * one screen at a time as the app's back button does. A reload keeps its entries as they were.
 */
export function seedHistory(chapterOf: (id: string) => Chapter | null) {
  chapterLookup = chapterOf;
  installHistory();
  // Debug pages (#/debug/…, e.g. the accessory contact sheet) are not app screens: leave
  // their address alone instead of turning it into the home screen.
  if (window.location.hash.startsWith("#/debug/")) return;
  const state = readState();
  if (state) {
    // Reloaded with a sheet open: the sheet is gone, so the entry is the screen's own now.
    if (sheetToken() !== undefined) window.history.replaceState(state, "", window.location.href);
    remember();
    return;
  }
  const route = currentRoute();
  const chain = ancestors(route);
  const root = chain[0] ?? route;
  let entry: EntryState = { nyandoku: 2, trail: [], pos: 0 };
  window.history.replaceState(entry, "", routeHash(root));
  let at = root;
  for (const next of [...chain.slice(1), ...(chain.length > 0 ? [route] : [])]) {
    pushOnto(entry, at, next);
    entry = readState()!;
    at = next;
  }
  remember();
}

/** Listen to the browser's back and forward once for the whole app. */
export function installHistory() {
  if (installed) return;
  installed = true;
  remember();
  const onStep = () => {
    stepping = 0;
    if (pending) {
      const base = readState();
      const route = pending.route;
      window.clearTimeout(pending.timer);
      pending = null;
      if (base) pushOnto(base, currentRoute(), route);
      announce();
      return;
    }
    const state = readState();
    const token = sheetToken();
    // An entry left by a sheet that was closed with its button: it shows the same screen as
    // the entry before it, so keep going in the direction the step went.
    if (state && token !== undefined && !isOpenSheet(token)) {
      const forward = state.pos > last.state.pos;
      last = { route: currentRoute(), state };
      if (forward) window.history.forward();
      else window.history.back();
      return;
    }
    // An address typed into the bar (or set by code) is a new screen after the last one.
    if (!state) {
      const adopted: EntryState = { nyandoku: 2, trail: [...last.state.trail, { route: last.route, pos: last.state.pos }], pos: last.state.pos + 1 };
      window.history.replaceState(adopted, "", window.location.href);
    }
    announce();
  };
  window.addEventListener("popstate", onStep);
  window.addEventListener("hashchange", () => {
    if (!readState()) onStep();
  });
}

/** Step back through history to the entry at `pos`, then open `route` on top of it. */
function jumpThenPush(pos: number, route: Route) {
  const state = readState();
  if (!state || pos >= state.pos) {
    navigateFromHere(route);
    return;
  }
  if (pending) window.clearTimeout(pending.timer);
  // If the step never lands (the entry is gone), open the screen where we are.
  const timer = window.setTimeout(() => {
    pending = null;
    navigateFromHere(route);
  }, 1000);
  pending = { route, timer };
  step(pos - state.pos);
}

function navigateFromHere(route: Route) {
  const from = currentRoute();
  const state = readState() ?? { nyandoku: 2, trail: [], pos: 0 };
  if (sameRoute(from, route) && sheetToken() === undefined) return;
  if (sheetToken() !== undefined) {
    // On a sheet's entry: the screen's own entry is the one before it. Take the sheet's place.
    const base: EntryState = { nyandoku: 2, trail: [...state.trail, { route: from, pos: state.pos - 1 }], pos: state.pos };
    window.history.replaceState(base, "", routeHash(route));
  } else {
    pushOnto(state, from, route);
  }
  announce();
}

/** Where `target` sits in the history behind the current entry, if it is there. */
function findBehind(target: Route): Step | undefined {
  const trail = readState()?.trail ?? [];
  for (let i = trail.length - 1; i >= 0; i--) if (sameRoute(trail[i]!.route, target)) return trail[i];
  return undefined;
}

/**
 * Open a screen. `replace` swaps the current entry and keeps the screens behind it, so back
 * skips the screen being left (next level, a chapter tab). `from` opens it on top of that
 * screen instead of the current one, stepping back through history to it first (今日の1問
 * from a puzzle: its back goes home, and so does the browser's).
 */
export function navigate(route: Route, options: { replace?: boolean; from?: Route } = {}) {
  if (options.replace) {
    const state = readState() ?? { nyandoku: 2, trail: [], pos: 0 };
    window.history.replaceState(state, "", routeHash(route));
    announce();
    return;
  }
  if (options.from && !sameRoute(options.from, currentRoute())) {
    const base = findBehind(options.from);
    if (base) {
      jumpThenPush(base.pos, route);
      return;
    }
  }
  navigateFromHere(route);
}

/**
 * Go back to `target`. When that screen is behind this entry in history, step back to it,
 * so the browser's forward and back stay in order. Otherwise step back to its parent screen
 * and open it from there, so the browser's back goes where its back button will.
 */
export function goBackTo(target: Route) {
  const state = readState();
  const found = findBehind(target);
  if (state && found) {
    step(found.pos - state.pos);
    return;
  }
  const parent = parentOf(target, chapterLookup);
  const base = parent ? findBehind(parent) : undefined;
  if (base) {
    jumpThenPush(base.pos, target);
    return;
  }
  window.history.replaceState(state ?? { nyandoku: 2, trail: [], pos: 0 }, "", routeHash(target));
  announce();
}

/** The current screen, kept in step with the back gesture and with `navigate`. */
export function useRoute(): { route: Route; back: Route | null } {
  const [snapshot, setSnapshot] = useState(() => ({ route: currentRoute(), back: entryBack() }));
  useEffect(() => {
    installHistory();
    const sync = () => setSnapshot({ route: currentRoute(), back: entryBack() });
    sync();
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, []);
  return snapshot;
}
