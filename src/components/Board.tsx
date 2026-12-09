import { useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import type { CatLook } from "../game/cat-mood.ts";
import { letterInk, paintFor, regionLetter } from "../game/palette.ts";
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
  /** The cell a touch tap just marked: its × shows a moment later, in case a second tap makes it a cat. */
  lateMark?: number | null;
  /** A wrong cat just tried here: flash it before the × (token restarts the flash). */
  wrong?: { index: number; token: number } | null;
  /** The cat just placed: it lands with a small hop. Mounting with the cat plays it once. */
  landed?: number | null;
  cheer?: { smiled: ReadonlySet<number>; hopping: ReadonlySet<number> } | null;
  moods?: ReadonlyMap<number, CatLook & { replay?: number }> | null;
  shakeIndex?: number | null;
  shakeToken?: number;
  /** A ひらめき badge over the cat just placed; `token` restarts it. */
  aha?: { index: number; label: string; token: number } | null;
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerCancel: (event: ReactPointerEvent<HTMLDivElement>) => void;
  /**
   * A press that did not come from a pointer: Enter or Space on a focused cell, or a
   * screen reader's activate. One press acts like one tap; `taps: 2` places or lifts a cat.
   */
  onKeyTap?: (index: number, taps: 1 | 2) => void;
  /** Show each color's letter in the cell corner (settings: 色に文字を添える). */
  letters?: boolean;
};

/** How long after a pointer gesture a click still belongs to it (and is not a separate press). */
const POINTER_CLICK_MS = 600;

export function Board({ puzzle, user, conflicts, hint, preview, previewMode = "mark", lateMark = null, wrong = null, landed = null, cheer = null, moods = null, shakeIndex = null, shakeToken = 0, aha = null, onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onKeyTap, letters = false }: BoardProps) {
  const given = new Set(puzzle.givens);
  const paints = paintFor(puzzle);
  const gap = puzzle.size >= 10 ? 3 : puzzle.size >= 7 ? 4 : 6;
  const targets = new Set(hint?.targets ?? []);
  const focus = hint && hint.focus.length > 0 ? new Set(hint.focus) : null;
  // Roving focus: Tab enters the board once, arrow keys move between cells.
  const [focusCell, setFocusCell] = useState(0);
  const lastPointerAt = useRef(Number.NEGATIVE_INFINITY);
  const cellCount = puzzle.size * puzzle.size;
  const tabCell = focusCell < cellCount ? focusCell : 0;

  function cellOf(target: EventTarget): number | null {
    const element = (target as HTMLElement).closest?.("[data-cell='true']");
    const value = element?.getAttribute("data-index");
    return value === null || value === undefined ? null : Number(value);
  }

  function moveFocus(board: HTMLElement, index: number) {
    setFocusCell(index);
    board.querySelector<HTMLElement>(`[data-index='${index}']`)?.focus();
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const index = cellOf(event.target);
    if (index === null) return;
    const row = Math.floor(index / puzzle.size);
    const col = index % puzzle.size;
    const last = puzzle.size - 1;
    const moves: Record<string, [number, number]> = {
      ArrowUp: [Math.max(0, row - 1), col],
      ArrowDown: [Math.min(last, row + 1), col],
      ArrowLeft: [row, Math.max(0, col - 1)],
      ArrowRight: [row, Math.min(last, col + 1)],
      Home: [row, 0],
      End: [row, last],
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      moveFocus(event.currentTarget, move[0] * puzzle.size + move[1]);
      return;
    }
    // A held key repeats: one press must stay one tap.
    if ((event.key === "Enter" || event.key === " ") && event.repeat) {
      event.preventDefault();
      return;
    }
    if ((event.key === "c" || event.key === "C") && !event.repeat && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      onKeyTap?.(index, 2);
    }
  }

  function onClick(event: ReactMouseEvent<HTMLDivElement>) {
    // Pointer taps are handled on pointerup. A click with no pointer behind it is a key
    // press or an assistive technology's activate.
    if (event.detail !== 0 || performance.now() - lastPointerAt.current < POINTER_CLICK_MS) return;
    const index = cellOf(event.target);
    if (index === null) return;
    setFocusCell(index);
    onKeyTap?.(index, 1);
  }

  return (
    <div
      data-testid="board"
      role="group"
      aria-label={`${puzzle.size}×${puzzle.size}の盤面。矢印キーで移動、Enter で×、すばやく2回か C でネコ`}
      className="grid w-full touch-none select-none [-webkit-touch-callout:none] [forced-color-adjust:none]"
      style={{
        gridTemplateColumns: `repeat(${puzzle.size}, minmax(0, 1fr))`,
        gap,
      }}
      onPointerDown={(event) => {
        lastPointerAt.current = performance.now();
        onPointerDown(event);
      }}
      onPointerMove={onPointerMove}
      onPointerUp={(event) => {
        lastPointerAt.current = performance.now();
        onPointerUp(event);
      }}
      onKeyDown={onKeyDown}
      onClick={onClick}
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
            tabIndex={index === tabCell ? 0 : -1}
            onFocus={() => setFocusCell(index)}
            aria-label={cellLabel(row, col, paints[region]?.name, state)}
            className={`relative flex aspect-square min-h-0 min-w-0 items-center justify-center transition-[opacity,filter] duration-200 ${hinted ? "hint-pulse" : ""} ${puzzle.size >= 10 ? "rounded-[6px]" : "rounded-[9px]"} ${shakeIndex === index ? "cell-shake" : ""}`}
            data-shake={shakeIndex === index ? String(shakeToken) : "0"}
            style={{
              backgroundColor: paints[region]?.color,
              boxShadow: cellShadow(hinted, state === "given"),
              opacity: dimmed ? 0.32 : undefined,
              filter: dimmed ? "saturate(0.4)" : undefined,
            }}
          >
            {/* Not under a cat: the face fills the cell, and that color is settled anyway. */}
            {letters && state !== "cat" && state !== "given" ? (
              <span
                aria-hidden="true"
                data-testid="region-letter"
                className={`pointer-events-none absolute top-[4%] left-[9%] leading-none font-black ${puzzle.size >= 10 ? "text-[9px]" : puzzle.size >= 8 ? "text-[10px]" : "text-[12px]"}`}
                style={{ color: letterInk(paints[region]?.color) }}
              >
                {regionLetter(paints[region]?.color)}
              </span>
            ) : null}
            <span className={`pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden ${puzzle.size >= 10 ? "rounded-[6px]" : "rounded-[9px]"}`}>
              {state === "mark" ? <MarkX className={lateMark === index && !previewed ? "mark-late" : undefined} /> : null}
              {state === "cat" || state === "given" ? (
                <span data-testid={landed === index && state === "cat" ? "cat-landed" : undefined} className={`flex h-full w-full items-center justify-center ${landed === index && state === "cat" ? "cat-land" : ""}`}>
                  <CatFace hop={cheer?.hopping.has(index) ?? false} {...catLook(state, index, cheer?.smiled.has(index) ?? false, moods)} />
                </span>
              ) : null}
              {conflict ? <SweatDrop /> : null}
              {wrong?.index === index ? (
                <span key={wrong.token} data-testid="wrong-cat" className={`wrong-flash absolute inset-0 flex items-center justify-center ${puzzle.size >= 10 ? "rounded-[6px]" : "rounded-[9px]"}`} style={{ backgroundColor: paints[region]?.color }}>
                  <CatFace mood="startle" replay={wrong.token} />
                </span>
              ) : null}
              {hinted && hint?.becomes === "mark" && state === "empty" ? <MarkX className="opacity-50" /> : null}
            </span>
            {aha && aha.index === index ? <AhaBadge key={aha.token} col={col} last={puzzle.size - 1} /> : null}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Floats up from the cell and fades. Kept inside the board at the left and right edges. It does
 * not name the technique: a name shown unasked feels like being handed a hint.
 */
function AhaBadge({ col, last }: { col: number; last: number }) {
  const side = col === 0 ? "left-0" : col === last ? "right-0" : "left-1/2 -translate-x-1/2";
  return (
    <span aria-hidden data-testid="aha" className={`pointer-events-none absolute bottom-[78%] z-20 ${side}`}>
      <span className="aha-pop flex flex-col items-center rounded-full bg-[#fffdf8] px-2 py-0.5 leading-none whitespace-nowrap shadow-[0_4px_12px_rgba(61,48,44,0.18)] ring-1 ring-[#f0c76a]">
        <span className="text-[12px] font-black text-[#96610f]">ひらめき！</span>
      </span>
    </span>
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

function cellLabel(row: number, col: number, color: string | undefined, state: VisualState): string {
  const mark = state === "given" ? "固定ネコ" : state === "cat" ? "ネコ" : state === "mark" ? "×" : "空き";
  return `${row + 1}行目、${col + 1}列目、${color ? `${color}のエリア、` : ""}${mark}`;
}
