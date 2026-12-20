import type { Page } from "@playwright/test";

/**
 * Turns every number on the screen into a long one, so the layout probe can see what happens when
 * a player's points, clears, streak, best time or rank grows past what a test save holds.
 *
 * Numbers on screen come from the player's data, and a test save has small ones: a row that fits
 * "120pt" can break at "12,480pt", and no fixed scene would show it. Instead of keeping a list of
 * every value and its largest case, this widens all of them at once, like pseudo-localization does
 * for translated text: each run of digits gets `extra` more digits, all "8" (the widest digit in
 * most fonts). Runs right after ":" (the seconds in 1:05) keep their length, since they never grow.
 *
 * A number that can't grow (a month, "3/11" cats on a board at most 11 wide) is given its real
 * limit in the app with `data-digits="2"` on the element or an ancestor: its runs become that many
 * 8s instead. A number that comes with the app's own data rather than the player's (a level's
 * number, a board's 6×6) is marked `data-digits="shipped"` and left as it is: the scenes already
 * show the real values, and the largest one ships with the app. Say why beside the attribute.
 *
 * Only text nodes change, and only until the app re-renders them; call it again after resizing.
 * Each call starts from the text the app last wrote, so calling it twice doesn't grow numbers twice.
 */
export async function lengthenNumbers(page: Page, extra = 2, least = 5): Promise<number> {
  return page.evaluate(([extra, least]) => {
    type Marked = Text & { __shortText?: string; __longText?: string };
    let changed = 0;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode() as Marked | null; node; node = walker.nextNode() as Marked | null) {
      // The app wrote new text since the last call: that is the short text now.
      if (node.__longText === undefined || node.data !== node.__longText) node.__shortText = node.data;
      const short = node.__shortText ?? node.data;
      if (!/\d/.test(short)) continue;
      const parent = node.parentElement;
      if (!parent || parent.closest("script, style, svg")) continue;
      const digits = parent.closest("[data-digits]")?.getAttribute("data-digits");
      if (digits === "shipped") continue;
      const limit = Number(digits ?? NaN);
      const long = short.replace(/\d+/g, (run, at: number) => {
        if (Number.isFinite(limit)) return "8".repeat(limit);
        if (at > 0 && short[at - 1] === ":") return "8".repeat(run.length);
        return "8".repeat(Math.max(run.length + extra, least));
      });
      if (long === node.data) continue;
      node.data = long;
      node.__longText = long;
      changed += 1;
    }
    return changed;
  }, [extra, least] as const);
}
