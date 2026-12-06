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
            className={`relative flex aspect-square min-h-0 min-w-0 items-center justify-center transition-[opacity,filter] duration-200 ${hinted ? "hint-pulse" : ""} ${puzzle.size >= 10 ? "rounded-[6px]" : "rounded-[9px]"} ${shakeIndex === index ? "cell-shake" : ""}`}
            data-shake={shakeIndex === index ? String(shakeToken) : "0"}
            style={{
              backgroundColor: paints[region]?.color,
              boxShadow: cellShadow(hinted, state === "given"),
              opacity: dimmed ? 0.32 : undefined,
              filter: dimmed ? "saturate(0.4)" : undefined,
            }}
          >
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
