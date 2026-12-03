import type { PointerEvent as ReactPointerEvent } from "react";
import type { CatLook } from "../game/cat-mood.ts";
import { paintFor } from "../game/palette.ts";
import type { CellUser, Puzzle } from "../game/types.ts";
import { CatFace, MarkX } from "./CatFace.tsx";

export type VisualState = "given" | "cat" | "mark" | "empty";

type BoardProps = {
  puzzle: Puzzle;
  user: readonly CellUser[];
  conflicts: ReadonlySet<number>;
  hintIndex: number | null;
  preview: ReadonlySet<number>;
  cheer?: { smiled: ReadonlySet<number>; hopping: ReadonlySet<number> } | null;
  moods?: ReadonlyMap<number, CatLook & { replay?: number }> | null;
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerCancel: (event: ReactPointerEvent<HTMLDivElement>) => void;
};

export function Board({ puzzle, user, conflicts, hintIndex, preview, cheer = null, moods = null, onPointerDown, onPointerMove, onPointerUp, onPointerCancel }: BoardProps) {
  const given = new Set(puzzle.givens);
  const paints = paintFor(puzzle);
  const gap = puzzle.size >= 10 ? 3 : puzzle.size >= 7 ? 4 : 6;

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
        const state: VisualState = preview.has(index) && stored === "empty" ? "mark" : stored;
        const conflict = (state === "cat" || state === "given") && conflicts.has(index);
        const hinted = hintIndex === index;
        return (
          <button
            key={index}
            type="button"
            data-testid={`cell-${row}-${col}`}
            data-cell="true"
            data-index={index}
            data-state={state}
            data-hint={hinted ? "true" : "false"}
            data-conflict={conflict ? "true" : "false"}
            data-color={paints[region]?.color ?? ""}
            aria-label={cellLabel(row, col, state)}
            className={`relative flex aspect-square min-h-0 min-w-0 items-center justify-center shadow-[0_1px_2px_rgba(78,64,55,0.16)] ${puzzle.size >= 10 ? "rounded-[8px]" : "rounded-[12px]"}`}
            style={{
              backgroundColor: paints[region]?.color,
              boxShadow: cellShadow(hinted, state === "given", conflict),
            }}
          >
            <span className={`pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden ${puzzle.size >= 10 ? "rounded-[8px]" : "rounded-[12px]"}`}>
              {state === "mark" ? <MarkX /> : null}
              {state === "cat" || state === "given" ? (
                <CatFace hop={cheer?.hopping.has(index) ?? false} {...catLook(state, index, cheer?.smiled.has(index) ?? false, moods)} />
              ) : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function cellShadow(hinted: boolean, given: boolean, conflict: boolean): string {
  const base = hinted
    ? "0 0 0 2px #fffdf8, 0 0 0 5px #3d302c, 0 1px 2px rgba(78,64,55,0.16)"
    : given
      ? "inset 0 0 0 2px rgba(255,255,255,0.92), 0 1px 2px rgba(78,64,55,0.16)"
      : "0 1px 2px rgba(78,64,55,0.16)";
  if (!conflict) return base;
  return `inset 0 0 0 2.5px rgba(214, 96, 104, 0.5), ${base}`;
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
