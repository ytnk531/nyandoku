import { useEffect, useState } from "react";
import { isChapter, type Chapter } from "./game/chapters.ts";

/**
 * The app has three screens, one under the other:
 *
 *   home ── levels/<chapter> ── play/<puzzle id>
 *     ├──── techniques (手筋集)
 *     └──── daily (今日の1問)
 *
 * Each one has its own address in the URL hash, so the browser's and the phone's back
 * gesture move between them like the on-screen back button does, and a reload stays put.
 * Settings, the cat room and the rule guide are dialogs over whichever screen is open.
 */
export type Route = { name: "home" } | { name: "techniques" } | { name: "daily" } | { name: "levels"; chapter: Chapter } | { name: "play"; id: string };

/**
 * What each history entry remembers: the screen the back button returns to, and whether that
 * screen is the entry right behind this one (then back steps through history; otherwise, as
 * after a reload of a deep link, it replaces this entry).
 */
type EntryState = { nyandoku: 1; back: Route | null; behind: boolean };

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
  if (parts[0] === "daily") return { name: "daily" };
  if (parts[0] === "play" && parts[1]) return { name: "play", id: decodeOrRaw(parts[1]) };
  return HOME;
}

export function routeHash(route: Route): string {
  if (route.name === "levels") return `#/levels/${route.chapter}`;
  if (route.name === "techniques") return "#/techniques";
  if (route.name === "daily") return "#/daily";
  if (route.name === "play") return `#/play/${encodeURIComponent(route.id)}`;
  return "#/";
}

export function sameRoute(a: Route | null, b: Route | null): boolean {
  if (!a || !b) return false;
  return routeHash(a) === routeHash(b);
}

/** The screen one level up. Home has none. */
export function parentOf(route: Route, chapterOf: (id: string) => Chapter | null): Route | null {
  if (route.name === "levels" || route.name === "techniques" || route.name === "daily") return HOME;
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
  return state && state.nyandoku === 1 ? { nyandoku: 1, back: state.back ?? null, behind: state.behind === true } : null;
}

export function currentRoute(): Route {
  return parseRoute(window.location.hash);
}

export function entryBack(): Route | null {
  return readState()?.back ?? null;
}

function announce() {
  window.dispatchEvent(new Event(EVENT));
}

/**
 * Open a screen. `replace` swaps the current entry and keeps where its back button went, so
 * back skips the screen being left (next level, a chapter tab). `back: null` with replace
 * forgets it, and the back button falls back to the parent screen.
 */
export function navigate(route: Route, options: { replace?: boolean; back?: null } = {}) {
  const from = currentRoute();
  if (options.replace) {
    const old = readState();
    const state: EntryState = options.back === null || !old ? { nyandoku: 1, back: null, behind: false } : old;
    window.history.replaceState(state, "", routeHash(route));
  } else {
    if (sameRoute(from, route)) return;
    window.history.pushState({ nyandoku: 1, back: from, behind: true } satisfies EntryState, "", routeHash(route));
  }
  announce();
}

/**
 * Go back to `target`. When the previous history entry is that screen, step back in history,
 * so the browser's forward/back stay in order. Otherwise replace this entry, so a later back
 * gesture does not land on the screen the player just left.
 */
export function goBackTo(target: Route) {
  const state = readState();
  if (state?.behind && sameRoute(state.back, target)) {
    window.history.back();
    return;
  }
  // From a puzzle opened by home's continue button up to its level list: home is still the
  // entry behind, so the list's own back button can step back to it.
  const keep = state?.behind === true && target.name === "levels" && sameRoute(state.back, HOME);
  window.history.replaceState({ nyandoku: 1, back: keep ? HOME : null, behind: keep } satisfies EntryState, "", routeHash(target));
  announce();
}

/** The current screen, kept in step with the back gesture and with `navigate`. */
export function useRoute(): { route: Route; back: Route | null } {
  const [snapshot, setSnapshot] = useState(() => ({ route: currentRoute(), back: entryBack() }));
  useEffect(() => {
    const sync = () => setSnapshot({ route: currentRoute(), back: entryBack() });
    window.addEventListener("popstate", sync);
    window.addEventListener("hashchange", sync);
    window.addEventListener(EVENT, sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("hashchange", sync);
      window.removeEventListener(EVENT, sync);
    };
  }, []);
  return snapshot;
}
