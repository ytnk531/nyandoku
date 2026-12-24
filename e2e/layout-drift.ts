import type { Page } from "@playwright/test";

/** One element's horizontal place, relative to the middle of the window. */
type Place = { label: string; offset: number; width: number };

/**
 * Where every visible element sits sideways, measured from the middle of the window. Above the
 * phone breakpoint the game is one centered column, so widening the window must move every part
 * of it together: an element whose distance from the middle changes is pinned to the window's
 * edge (or sized by it) instead of the column, which is the "looks fine on a phone, off to one
 * side on a PC" slip. Elements that move on their own (wandering cats, animations) are found by
 * measuring twice and left out.
 */
export async function horizontalPlaces(page: Page): Promise<Map<string, Place>> {
  const sample = () =>
    page.evaluate(() => {
      const ids = ((window as unknown as { __driftIds?: WeakMap<Element, number> }).__driftIds ??= new WeakMap());
      let next = (window as unknown as { __driftNext?: number }).__driftNext ?? 0;
      const middle = document.documentElement.clientWidth / 2;
      const out: [string, { label: string; offset: number; width: number }][] = [];
      /** The start of an element's text, without reading a long list's whole text for each of its ancestors. */
      const start = (element: Element) => {
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        let text = "";
        for (let node = walker.nextNode(); node && text.length <= 14; node = walker.nextNode()) text = (text + (node as Text).data).replace(/\s+/g, " ").trimStart();
        return text.trimEnd().slice(0, 14);
      };
      for (const element of document.body.querySelectorAll("*")) {
        const rect = element.getBoundingClientRect();
        if (rect.width < 1 || rect.height < 1) continue;
        const style = getComputedStyle(element);
        if (style.visibility === "hidden" || style.display === "contents") continue;
        if (!ids.has(element)) ids.set(element, next++);
        const testid = element.closest("[data-testid]")?.getAttribute("data-testid");
        const text = start(element);
        out.push([String(ids.get(element)), { label: `${testid ? `[${testid}] ` : ""}${element.tagName.toLowerCase()}「${text}」`, offset: rect.left - middle, width: rect.width }]);
      }
      (window as unknown as { __driftNext?: number }).__driftNext = next;
      return out;
    });
  const first = new Map(await sample());
  await page.waitForTimeout(400);
  const second = new Map(await sample());
  const steady = new Map<string, Place>();
  for (const [id, place] of second) {
    const before = first.get(id);
    if (before && Math.abs(before.offset - place.offset) <= 0.5 && Math.abs(before.width - place.width) <= 0.5) steady.set(id, place);
  }
  return steady;
}

/** Elements that sit differently against the middle at two window widths, both past the phone breakpoint. */
export function driftBetween(a: Map<string, Place>, b: Map<string, Place>, windowWidths: [number, number]): string[] {
  const found: string[] = [];
  const [wa, wb] = windowWidths;
  for (const [id, pa] of a) {
    const pb = b.get(id);
    if (!pb) continue;
    // Full-width backgrounds grow with the window and stay put against its edges.
    const fullA = Math.abs(pa.width - wa) <= 1 && Math.abs(pa.offset + wa / 2) <= 1;
    const fullB = Math.abs(pb.width - wb) <= 1 && Math.abs(pb.offset + wb / 2) <= 1;
    if (fullA && fullB) continue;
    if (Math.abs(pa.width - pb.width) > 1) found.push(`${pa.label}: 幅が ${Math.round(pa.width)}px → ${Math.round(pb.width)}px`);
    else if (Math.abs(pa.offset - pb.offset) > 1) found.push(`${pa.label}: 中央からの位置が ${Math.round(pa.offset)}px → ${Math.round(pb.offset)}px`);
  }
  return found;
}
