import type { PointerEvent as ReactPointerEvent } from "react";
import type { CatLook } from "../game/cat-mood.ts";
import { paintFor } from "../game/palette.ts";
import type { CellUser, Puzzle } from "../game/types.ts";
import { CatFace, MarkX, SweatDrop } from "./CatFace.tsx";

export type BoardHint = { targets: readonly number[]; focus: readonly number[]; becomes: "cat" | "mark" | "empty" };

export type VisualState = "given" | "cat" | "mark" | "empty";

type BoardProps = {
  puzzle: Puzzle;
  user: readonly CellUser[];
  conflicts: ReadonlySet<number>;
  /** Step 1 lights `focus` and dims the rest; step 2 also rings `targets`. */
  hint: BoardHint | null;
  preview: ReadonlySet<number>;
  /** What the preview cells will become: × on empty cells, or empty on × cells. */
  previewMode?: "mark" | "erase";
  cheer?: { smiled: ReadonlySet<number>; hopping: ReadonlySet<number> } | null;
  moods?: ReadonlyMap<number, CatLook & { replay?: number }> | null;
  shakeIndex?: number | null;
  shakeToken?: number;
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerCancel: (event: ReactPointerEvent<HTMLDivElement>) => void;
};

export function Board({ puzzle, user, conflicts, hint, preview, previewMode = "mark", cheer = null, moods = null, shakeIndex = null, shakeToken = 0, onPointerDown, onPointerMove, onPointerUp, onPointerCancel }: BoardProps) {
  const given = new Set(puzzle.givens);
  const paints = paintFor(puzzle);
  const gap = puzzle.size >= 10 ? 3 : puzzle.size >= 7 ? 4 : 6;
  const radius = puzzle.size >= 10 ? 6 : 9;
  const targets = new Set(hint?.targets ?? []);
  const focus = hint && hint.focus.length > 0 ? new Set(hint.focus) : null;

  return (
    <div
      data-testid="board"
      className="grid w-full touch-none select-none"
      style={{
        gridTemplateColumns: `repeat(${puzzle.size}, minmax(0, 1fr))`,
        gap,
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onContextMenu={(event) => event.preventDefault()}
    >
      {puzzle.regions.map((region, index) => {
        const row = Math.floor(index / puzzle.size);
        const col = index % puzzle.size;
        const stored: VisualState = given.has(index) ? "given" : (user[index] ?? "empty");
        const previewed = preview.has(index);
        const state: VisualState =
          previewed && previewMode === "mark" && stored === "empty" ? "mark" : previewed && previewMode === "erase" && stored === "mark" ? "empty" : stored;
        const conflict = (state === "cat" || state === "given") && conflicts.has(index);
        const hinted = targets.has(index);
        const dimmed = focus !== null && !focus.has(index);
        const color = paints[region]?.color;
        const join = joins(puzzle, index);
        return (
          <button
            key={shakeIndex === index ? `${index}-${shakeToken}` : index}
            type="button"
            data-testid={`cell-${row}-${col}`}
            data-cell="true"
            data-index={index}
            data-state={state}
            data-hint={hinted ? "true" : "false"}
            data-hint-focus={focus?.has(index) ? "true" : "false"}
            data-conflict={conflict ? "true" : "false"}
            data-color={paints[region]?.color ?? ""}
            aria-label={cellLabel(row, col, state)}
            className={`relative flex aspect-square min-h-0 min-w-0 items-center justify-center transition-[opacity,filter] duration-200 ${hinted ? "hint-pulse" : ""} ${shakeIndex === index ? "cell-shake" : ""}`}
            data-shake={shakeIndex === index ? String(shakeToken) : "0"}
            style={{
              borderRadius: cornerRadius(join, radius),
              boxShadow: cellShadow(hinted, state === "given"),
              opacity: dimmed ? 0.32 : undefined,
              filter: dimmed ? "saturate(0.4)" : undefined,
            }}
          >
            <RegionFill color={color} join={join} gap={gap} radius={radius} />
            <span className={`pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden ${puzzle.size >= 10 ? "rounded-[6px]" : "rounded-[9px]"}`}>
              {state === "mark" ? <MarkX /> : null}
              {state === "cat" || state === "given" ? (
                <CatFace hop={cheer?.hopping.has(index) ?? false} {...catLook(state, index, cheer?.smiled.has(index) ?? false, moods)} />
              ) : null}
              {conflict ? <SweatDrop /> : null}
              {hinted && hint?.becomes === "mark" && state === "empty" ? <MarkX className="opacity-50" /> : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Which neighbors share this cell's color. Same-color cells are drawn as one shape. */
export type Join = { up: boolean; down: boolean; left: boolean; right: boolean; downRight: boolean };

export function joins(puzzle: Pick<Puzzle, "size" | "regions">, index: number): Join {
  const { size, regions } = puzzle;
  const row = Math.floor(index / size);
  const col = index % size;
  const same = (r: number, c: number) => r >= 0 && c >= 0 && r < size && c < size && regions[r * size + c] === regions[index];
  return {
    up: same(row - 1, col),
    down: same(row + 1, col),
    left: same(row, col - 1),
    right: same(row, col + 1),
    downRight: same(row + 1, col + 1),
  };
}

/** Round only the corners where the color ends on both sides. */
function cornerRadius(join: Join, radius: number): string {
  const r = (a: boolean, b: boolean) => (a || b ? "0" : `${radius}px`);
  return `${r(join.up, join.left)} ${r(join.up, join.right)} ${r(join.down, join.right)} ${r(join.down, join.left)}`;
}

/**
 * The cell's color, reaching across the gap to the right and below when the
 * neighbor has the same color, so each color reads as one shape and the white
 * gaps that remain are the borders between colors.
 */
function RegionFill({ color, join, gap, radius }: { color: string | undefined; join: Join; gap: number; radius: number }) {
  // Inside a color the gap stays visible as a slightly darker line, so cells can still be counted.
  const seam = color ? `color-mix(in srgb, ${color} 84%, #5a3a2a)` : undefined;
  return (
    <>
      <span aria-hidden className="pointer-events-none absolute inset-0" style={{ backgroundColor: color, borderRadius: cornerRadius(join, radius) }} />
      {join.right ? <span aria-hidden data-join="right" className="pointer-events-none absolute top-0 bottom-0" style={{ left: "100%", width: gap, backgroundColor: seam }} /> : null}
      {join.down ? <span aria-hidden data-join="down" className="pointer-events-none absolute right-0 left-0" style={{ top: "100%", height: gap, backgroundColor: seam }} /> : null}
      {join.right && join.down && join.downRight ? (
        <span aria-hidden className="pointer-events-none absolute" style={{ left: "100%", top: "100%", width: gap, height: gap, backgroundColor: seam }} />
      ) : null}
    </>
  );
}

function cellShadow(hinted: boolean, given: boolean): string {
  if (hinted) return "0 0 0 2px #fffdf8, 0 0 0 4px #8d5e4a";
  if (given) return "inset 0 0 0 2px rgba(255,255,255,0.92)";
  return "none";
}

function catLook(
  state: VisualState,
  index: number,
  smiling: boolean,
  moods: ReadonlyMap<number, CatLook & { replay?: number }> | null,
): CatLook & { replay: number } {
  if (smiling) return { mood: "smile", lookX: 0, lookY: 0, replay: 0 };
  if (state === "given") return { mood: "sleep", lookX: 0, lookY: 0, replay: 0 };
  const look = moods?.get(index);
  return { mood: look?.mood ?? "calm", lookX: look?.lookX ?? 0, lookY: look?.lookY ?? 0, replay: look?.replay ?? 0 };
}

function cellLabel(row: number, col: number, state: VisualState): string {
  const mark = state === "given" ? "固定ネコ" : state === "cat" ? "ネコ" : state === "mark" ? "×" : "空き";
  return `${row + 1}行目、${col + 1}列目、${mark}`;
}
