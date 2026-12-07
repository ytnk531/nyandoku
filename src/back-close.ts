import { useEffect, useRef } from "react";

/**
 * The phone's back gesture closes an open sheet instead of leaving the screen under it.
 * Opening a sheet adds a history entry with the same URL; back pops it and closes the sheet.
 * Closing the sheet any other way steps back over that entry, so history stays as it was.
 * The next sheet waits for that step to land before adding its own entry: a sheet that opens
 * as another closes (settings → 遊び方) would otherwise be closed by the first one's step back.
 */
let settling: Promise<void> = Promise.resolve();
const openTokens = new Set<string>();

/** Whether the history entry with this token belongs to a sheet that is still open. */
export function isOpenSheet(token: string): boolean {
  return openTokens.has(token);
}

type SheetState = { nyandokuSheet?: string };

function stateToken(): string | undefined {
  return (window.history.state as SheetState | null)?.nyandokuSheet;
}

export function useBackToClose(onClose: () => void): void {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const token = Math.random().toString(36).slice(2);
    let alive = true;
    let pushed = false;
    const onPop = () => {
      if (!pushed || stateToken() === token) return;
      // Our entry is gone: back was pressed.
      pushed = false;
      openTokens.delete(token);
      window.removeEventListener("popstate", onPop);
      close.current();
    };
    void settling.then(() => {
      if (!alive) return;
      const state = (window.history.state as Record<string, unknown> | null) ?? {};
      // One entry further on than the screen's own, so a step onto it later says which way it went.
      const pos = typeof state.pos === "number" ? { pos: state.pos + 1 } : {};
      openTokens.add(token);
      window.history.pushState({ ...state, ...pos, nyandokuSheet: token }, "", window.location.href);
      pushed = true;
      window.addEventListener("popstate", onPop);
    });
    return () => {
      alive = false;
      openTokens.delete(token);
      window.removeEventListener("popstate", onPop);
      if (!pushed || stateToken() !== token) return;
      settling = new Promise((resolve) => {
        const done = () => {
          window.removeEventListener("popstate", done);
          window.clearTimeout(timer);
          resolve();
        };
        const timer = window.setTimeout(done, 500);
        window.addEventListener("popstate", done);
        window.history.back();
      });
    };
  }, []);
}
