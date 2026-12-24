import { type Game, type Puzzle, U } from "./base.ts";
import { plain, type Reading } from "./read.ts";
import { centers } from "./state.ts";

export type Box = { x: number; y: number; w: number; h: number };
const EDGE = 0.07;
export function boxOf(game: Game, p: Puzzle): Box {
  const [top, right, bottom, left] = game.margin?.(p) ?? [0, 0, 0, 0];
  return { x: -(left + EDGE) * U, y: -(top + EDGE) * U, w: (p.w + left + right + EDGE * 2) * U, h: (p.h + top + bottom + EDGE * 2) * U };
}
/** A highlight over one cell, line or crossing. */
export function spotShape(game: Game, [x, y]: [number, number], cls: string): string {
  if (game.kind === "edge" || game.kind === "bridge") return `<circle class="${cls}" cx="${x}" cy="${y}" r="12"/>`;
  return `<rect class="${cls}" x="${x - U / 2 + 1}" y="${y - U / 2 + 1}" width="${U - 2}" height="${U - 2}" rx="5"/>`;
}

export type Look = {
  state: readonly number[];
  notes: readonly number[];
  reading: Reading;
  /** Cells to tint under the marks, and shapes to lay over everything. */
  shades: [number, string][];
  front: string;
  /** The cell a tap just marked: shown a moment later, in case a second tap follows. */
  late: number;
};

/** Keeps one <g> per cell, so only what changed is redrawn and new marks can pop in. */
export function makeDrawer(svg: SVGSVGElement, game: Game, p: Puzzle, given: readonly boolean[], locked: readonly boolean[]) {
  const spots = centers(game, p);
  const layers = ["under", "scene", "shade", "marks", "over", "front"] as const;
  svg.innerHTML = layers.map((name) => `<g data-layer="${name}">${name === "marks" ? spots.map(() => "<g></g>").join("") : ""}</g>`).join("");
  const [under, scene, shade, marks, over, front] = layers.map((name) => svg.querySelector<SVGGElement>(`[data-layer="${name}"]`)!) as [SVGGElement, SVGGElement, SVGGElement, SVGGElement, SVGGElement, SVGGElement];
  under.innerHTML = game.under(p);
  const cells = [...marks.children] as SVGGElement[];
  const last = new Map<Element, string>();
  const set = (at: Element, html: string) => {
    if (last.get(at) === html) return false;
    last.set(at, html);
    at.innerHTML = html;
    return true;
  };
  const values = game.values(p);
  let before: readonly number[] | null = null;
  return (look: Look) => {
    const { state, reading } = look;
    set(scene, game.scene?.(p, state) ?? "");
    set(shade, look.shades.map(([cell, cls]) => spotShape(game, spots[cell]!, cls)).join("") + [...reading.bad].map((cell) => spotShape(game, spots[cell]!, "bad")).join(""));
    for (const [cell, at] of cells.entries()) {
      const value = state[cell]!;
      const [x, y] = spots[cell]!;
      const ruled = value < 0 && reading.ruled.has(cell);
      const shown = value >= 0 || ruled;
      const html = shown && (!locked[cell] || given[cell]) ? game.mark(ruled ? 0 : value, x, y, cell, p, state) : noteText(game, values, look.notes[cell]!, x, y);
      const changed = set(at, html);
      const fresh = changed && before !== null && value >= 0 && before[cell] !== value;
      const cls = `${given[cell] ? "given" : ""} ${ruled ? "ruled" : ""} ${reading.bad.has(cell) ? "fault" : ""} ${look.late === cell ? "late" : fresh ? `fresh v${value}` : (at.getAttribute("class") ?? "").match(/fresh v\d+/)?.[0] ?? ""}`.replace(/\s+/g, " ").trim();
      if (at.getAttribute("class") !== cls) at.setAttribute("class", value < 0 ? cls.replace(/fresh v\d+/, "") : cls);
    }
    set(over, game.over?.(p, reading.full, reading.tone) ?? "");
    set(front, look.front);
    before = [...state];
  };
}

export function noteText(game: Game, values: readonly number[], mask: number, x: number, y: number): string {
  if (!mask) return "";
  return values
    .map((value, slot) =>
      mask & (1 << value)
        ? `<text class="memo" x="${x + ((slot % 3) - 1) * 11}" y="${y + (Math.floor(slot / 3) - (values.length > 6 ? 1 : 0.5)) * 11}" font-size="11" text-anchor="middle" dominant-baseline="central">${game.label(value)}</text>`
        : "",
    )
    .join("");
}

/** A board that is only looked at: the pictures in 遊び方. */
export function still(game: Game, p: Puzzle, state: readonly number[], lit: readonly number[] = [], bad: readonly number[] = []): string {
  const box = boxOf(game, p);
  const spots = centers(game, p);
  const { full, tone } = plain(state);
  const given = (cell: number) => p.g?.[cell] === "1";
  const marks = state.map((value, cell) => (value < 0 ? "" : `<g class="${given(cell) ? "given" : ""}">${game.mark(value, ...spots[cell]!, cell, p, state)}</g>`)).join("");
  return `<svg class="board still" viewBox="${box.x} ${box.y} ${box.w} ${box.h}" aria-hidden="true">${game.under(p)}${game.scene?.(p, state) ?? ""}${lit.map((cell) => spotShape(game, spots[cell]!, "look")).join("")}${bad.map((cell) => spotShape(game, spots[cell]!, "bad")).join("")}${marks}${game.over?.(p, full, tone) ?? ""}</svg>`;
}
