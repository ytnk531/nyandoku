import { useEffect, useRef } from "react";

/**
 * Where focus goes when the screen changes. The button that was pressed is gone with the old
 * screen, and focus would fall back to the page: a screen reader or keyboard player would start
 * over from the top with no word of what opened. So focus goes to the part last used on the new
 * screen (back on the level list, the level just played), or else to its heading. Nothing moves
 * when something already took focus (a dialog, the board).
 */
export function useScreenFocus(routeKey: string) {
  const shown = useRef(routeKey);
  const lastUsed = useRef(new Map<string, string>());

  useEffect(() => {
    const onFocus = (event: FocusEvent) => {
      const part = event.target instanceof Element ? event.target.closest("[data-testid]") : null;
      const name = part?.getAttribute("data-testid");
      if (name) lastUsed.current.set(shown.current, name);
    };
    document.addEventListener("focusin", onFocus);
    return () => document.removeEventListener("focusin", onFocus);
  }, []);

  useEffect(() => {
    if (shown.current === routeKey) return;
    shown.current = routeKey;
    const remembered = lastUsed.current.get(routeKey);
    // The new screen may still be loading (a lazy chunk): look again each frame for a while.
    let id = 0;
    let frames = 0;
    const look = () => {
      if (focusOnArrival(remembered) || (frames += 1) > 120) return;
      id = window.requestAnimationFrame(look);
    };
    id = window.requestAnimationFrame(look);
    return () => window.cancelAnimationFrame(id);
  }, [routeKey]);
}

/** True once nothing is left to do: focus is somewhere already, or it was put somewhere now. */
function focusOnArrival(remembered: string | undefined): boolean {
  const active = document.activeElement;
  if (active && active !== document.body && active.isConnected) return true;
  const heading = document.querySelector<HTMLElement>("main h1");
  // A screen still loading (aria-busy) is about to be replaced: wait for the real one.
  if (!heading || heading.closest("[aria-busy='true']")) return false;
  const part = remembered ? document.querySelector<HTMLElement>(`main [data-testid="${CSS.escape(remembered)}"]`) : null;
  if (part && !part.matches(":disabled")) {
    part.focus({ preventScroll: false });
    if (document.activeElement === part) return true;
  }
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
  return true;
}
