import type { Page } from "@playwright/test";

/**
 * A screen-wide check for the layout slips that keep coming back at some widths:
 * text running into other text or a button, buttons on top of each other, and text or buttons
 * cut off at the screen's left or right edge.
 *
 * It needs no list of parts: it looks at every visible text run (by its glyph boxes) and every
 * control and picture (img) in the top layer (the open dialog, or the page when none is open). Parts inside a
 * scroll area are clipped to what the area shows; text cut off at a side of its box, or a line cut
 * at the top or bottom of a box that does not scroll, counts as a problem. Give an overlay that is meant to cover the screen under it (the clear banner, a
 * full-screen room) data-layout-layer, and what it covers is left out. Mark a single part that is
 * meant to sit on another with data-layout-overlay, and it is left out.
 */
export async function layoutProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    type Rect = { left: number; top: number; right: number; bottom: number };
    type Part = { kind: "text" | "control" | "image"; element: Element; node: Node; rect: Rect; label: string };
    const TOLERANCE = 1;
    const width = document.documentElement.clientWidth;

    const dialogs = [...document.querySelectorAll("[role='dialog'], [role='alertdialog']")].filter((node) => {
      const rect = node.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
    const root = dialogs.at(-1) ?? document.body;

    const intersect = (a: Rect, b: Rect): Rect => ({
      left: Math.max(a.left, b.left),
      top: Math.max(a.top, b.top),
      right: Math.min(a.right, b.right),
      bottom: Math.min(a.bottom, b.bottom),
    });
    const empty = (rect: Rect) => rect.right - rect.left <= TOLERANCE || rect.bottom - rect.top <= TOLERANCE;

    // A long list has thousands of parts under the same few ancestors: what an element takes from
    // its ancestors is worked out once per element and passed down. Nothing on the page changes
    // while this runs, so the answers stay right.
    const styles = new Map<Element, CSSStyleDeclaration>();
    const styleOf = (element: Element) => {
      let style = styles.get(element);
      if (!style) styles.set(element, (style = getComputedStyle(element)));
      return style;
    };
    const inherited = <T,>(work: (element: Element, parent: (element: Element) => T) => T) => {
      const known = new Map<Element, T>();
      const get = (element: Element): T => {
        if (!known.has(element)) known.set(element, work(element, get));
        return known.get(element)!;
      };
      return get;
    };
    const EVERYWHERE: Rect = { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };

    const hidden = inherited<boolean>((element, get) => {
      const style = styleOf(element);
      if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return true;
      if (element.hasAttribute("data-layout-overlay")) return true;
      return element.parentElement ? get(element.parentElement) : false;
    });
    /** What the element's scroll areas and clipping parents let show, and whether one of them scrolls sideways. */
    const clipOf = inherited<{ clip: Rect; sideScroll: boolean }>((element, get) => {
      if (element === document.documentElement) return { clip: EVERYWHERE, sideScroll: false };
      const outer = element.parentElement ? get(element.parentElement) : { clip: EVERYWHERE, sideScroll: false };
      const style = styleOf(element);
      if (style.overflowX === "visible" && style.overflowY === "visible") return outer;
      const side = (style.overflowX === "auto" || style.overflowX === "scroll") && element.scrollWidth > element.clientWidth;
      return { clip: intersect(outer.clip, element.getBoundingClientRect()), sideScroll: outer.sideScroll || side };
    });
    /** What boxes that don't scroll up and down let show: text cut there can't be scrolled into view. */
    const fixedClipOf = inherited<Rect>((element, get) => {
      if (element === document.documentElement) return EVERYWHERE;
      const style = styleOf(element);
      // Text in a box that scrolls up and down can be scrolled into that box's view: boxes
      // further out only cut the scroll box itself, which its own text and parts show.
      if ((style.overflowY === "auto" || style.overflowY === "scroll") && element.scrollHeight > element.clientHeight) return EVERYWHERE;
      const outer = element.parentElement ? get(element.parentElement) : EVERYWHERE;
      return style.overflowY === "visible" ? outer : intersect(outer, element.getBoundingClientRect());
    });
    /** The nearest box drawn around an element: a background, a border or a ring of its own. */
    const boxOf = inherited<Element | null>((element, get) => {
      if (element === document.body) return null;
      const style = styleOf(element);
      const painted =
        (style.backgroundColor !== "rgba(0, 0, 0, 0)" && style.backgroundColor !== "transparent") ||
        style.backgroundImage !== "none" ||
        ["top", "right", "bottom", "left"].some((side) => style.getPropertyValue(`border-${side}-style`) !== "none" && parseFloat(style.getPropertyValue(`border-${side}-width`)) > 0) ||
        style.boxShadow !== "none";
      if (painted) return element;
      return element.parentElement ? get(element.parentElement) : null;
    });
    const name = inherited<string>((element) => {
      const id = element.closest("[data-testid]")?.getAttribute("data-testid");
      const picture = element instanceof HTMLImageElement ? element.alt || element.src.split("/").pop()?.split("?")[0] || "" : "";
      const text = ((element.textContent ?? "").trim() || picture).replace(/\s+/g, " ").slice(0, 16);
      return `${id ? `[${id}] ` : ""}${element.tagName.toLowerCase()}「${text}」`;
    });

    const parts: Part[] = [];
    const problems: string[] = [];
    const add = (kind: Part["kind"], element: Element, node: Node, raw: Rect) => {
      const { clip, sideScroll } = clipOf(element);
      const rect = intersect(raw, clip);
      // Scrolled out of view up or down (a long list) is fine; only look at what is in view vertically.
      if (rect.bottom - rect.top <= TOLERANCE) return;
      if (!sideScroll) {
        // The screen is the last clip: anything past its sides can't be scrolled to.
        const seen = intersect(rect, { left: 0, top: -Infinity, right: width, bottom: Infinity });
        const lost = raw.right - raw.left - Math.max(0, seen.right - seen.left);
        if (lost > TOLERANCE) {
          const where = raw.left < Math.max(0, clip.left) ? "左" : "右";
          problems.push(`${name(element)} が${where}で切れている・はみ出している (${Math.round(raw.right - raw.left)}px のうち ${Math.round(lost)}px が見えない)`);
        }
      }
      if (kind === "text") {
        // A line of text partly cut off at the top or bottom of a box that doesn't scroll is unreadable.
        const fixed = fixedClipOf(element);
        const shown = Math.min(raw.bottom, fixed.bottom) - Math.max(raw.top, fixed.top);
        const full = raw.bottom - raw.top;
        if (shown > TOLERANCE && full - shown > Math.max(2, full * 0.15)) {
          const where = raw.top < fixed.top ? "上" : "下";
          problems.push(`${name(element)} が${where}で切れている (高さ ${Math.round(full)}px のうち ${Math.round(full - shown)}px が見えない)`);
        }
      }
      if (kind === "text") {
        // Text that runs out of the box drawn around it (a pill, a badge, a button): nothing may sit
        // on it, but the words spill past the edge of their own background. A longer number than the
        // test save's (e2e/long-values.ts) usually breaks this way first.
        const box = boxOf(element);
        if (box) {
          const edge = box.getBoundingClientRect();
          const out = Math.max(edge.left - raw.left, raw.right - edge.right);
          if (out > TOLERANCE) problems.push(`${name(element)} が ${name(box)} の枠から${edge.left - raw.left > raw.right - edge.right ? "左" : "右"}にはみ出している (${Math.round(out)}px)`);
        }
      }
      if (empty(rect)) return;
      parts.push({ kind, element, node, rect, label: name(element) });
    };

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent?.trim() || !node.parentElement || hidden(node.parentElement)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of range.getClientRects()) {
        if (rect.width > 0 && rect.height > 0) add("text", node.parentElement, node, rect);
      }
    }
    for (const control of root.querySelectorAll("button, a[href], input, select, textarea, [role='button'], [role='tab']")) {
      if (hidden(control)) continue;
      add("control", control, control, control.getBoundingClientRect());
    }

    // Pictures (cats, items) may sit on buttons or each other, but not on words.
    for (const image of root.querySelectorAll("img")) {
      if (hidden(image)) continue;
      add("image", image, image, image.getBoundingClientRect());
    }

    // A part under an overlay that is meant to cover it (data-layout-layer: the clear banner, the
    // full-screen cat room) is covered, not misplaced: leave it out.
    const layers = [...document.querySelectorAll("[data-layout-layer]")].filter((layer) => !hidden(layer));
    const covered = (part: Part) =>
      layers.some((layer) => !layer.contains(part.element) && !empty(intersect(part.rect, layer.getBoundingClientRect())));
    const shown = parts.filter((part) => !covered(part));
    parts.length = 0;
    parts.push(...shown);

    // Only parts that share some height can overlap: go down the page and compare each part with
    // those still open at its top, not with every other one.
    const pairs: [number, number][] = [];
    const down = parts.map((_, index) => index).sort((a, b) => parts[a]!.rect.top - parts[b]!.rect.top);
    let open: number[] = [];
    for (const index of down) {
      const { rect } = parts[index]!;
      open = open.filter((other) => parts[other]!.rect.bottom > rect.top);
      for (const other of open) if (!empty(intersect(rect, parts[other]!.rect))) pairs.push(index < other ? [index, other] : [other, index]);
      open.push(index);
    }
    pairs.sort(([a, b], [c, d]) => a - c || b - d);

    const seen = new Set<string>();
    for (const [i, j] of pairs) {
      const a = parts[i]!;
      const b = parts[j]!;
      if (a.node === b.node) continue;
      if (a.kind === "image" || b.kind === "image") {
        if ((a.kind === "image" ? b : a).kind !== "text") continue;
      } else if (a.kind === "text" && b.kind === "text") {
        // Any two runs of text, even inside one button, must not overlap.
      } else if (a.kind === "control" && b.kind === "control") {
        if (a.element.contains(b.element) || b.element.contains(a.element)) continue;
      } else {
        // Text inside a control is that control's label.
        const [text, control] = a.kind === "text" ? [a, b] : [b, a];
        if (control.element.contains(text.element)) continue;
      }
      const key = `${a.label} × ${b.label}`;
      if (seen.has(key)) continue;
      seen.add(key);
      problems.push(`${a.label} と ${b.label} が重なっている`);
    }
    return problems;
  });
}
