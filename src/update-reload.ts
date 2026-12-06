/**
 * A new deploy's service worker takes over open pages at once (skipWaiting + clientsClaim),
 * and the old page has to reload to match it. Reloading right away cut into whatever the
 * player was doing: a deploy lands up to ten times a day, and the page checks for one each time
 * it comes back to the front. So the reload waits for a calm moment: the page going to the
 * background, or the player moving to another screen. The board is saved on every move, so
 * either way nothing is lost.
 */
type Doc = Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener">;
type Win = Pick<Window, "addEventListener" | "removeEventListener">;

export function reloadWhenCalm(reload: () => void = () => window.location.reload(), doc: Doc = document, win: Win = window): void {
  if (doc.visibilityState === "hidden") {
    reload();
    return;
  }
  let done = false;
  const go = () => {
    if (done) return;
    done = true;
    doc.removeEventListener("visibilitychange", onVisibility);
    win.removeEventListener("hashchange", go);
    reload();
  };
  const onVisibility = () => {
    if (doc.visibilityState === "hidden") go();
  };
  doc.addEventListener("visibilitychange", onVisibility);
  win.addEventListener("hashchange", go);
}
