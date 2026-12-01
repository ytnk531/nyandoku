import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from "react";
import { REGION_META, type CellUser, type Puzzle } from "../game/types.ts";
import { CatFace, MarkX } from "./CatFace.tsx";

export type VisualState = "given" | "cat" | "mark" | "empty";

type BoardProps = {
  puzzle: Puzzle;
  user: readonly CellUser[];
  shade: ReadonlySet<number>;
  conflicts: ReadonlySet<number>;
  hintIndex: number | null;
  showShade: boolean;
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => void;
};

export function Board({
  puzzle,
  user,
  shade,
  conflicts,
  hintIndex,
  showShade,
  onPointerDown,
  onPointerMove,
  onPointerUp,
}: BoardProps) {
  const slotRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const slot = slotRef.current;
    const board = boardRef.current;
    if (!slot || !board) return;
    const fit = () => {
      const size = Math.max(0, Math.min(slot.clientWidth, slot.clientHeight) - 8);
      board.style.width = `${size}px`;
      board.style.height = `${size}px`;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(slot);
    return () => observer.disconnect();
  }, [puzzle.size]);

  const given = new Set(puzzle.givens);

  return (
    <div ref={slotRef} className="grid h-full min-h-0 w-full min-w-0 content-start justify-items-center overflow-hidden px-1 pt-1">
      <div
        ref={boardRef}
        data-testid="board"
        className="grid max-h-full max-w-full touch-none select-none"
        style={{
          gridTemplateColumns: `repeat(${puzzle.size}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${puzzle.size}, minmax(0, 1fr))`,
          gap: puzzle.size >= 7 ? 3 : 5,
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onContextMenu={(event) => event.preventDefault()}
      >
        {puzzle.regions.map((region, index) => {
          const row = Math.floor(index / puzzle.size);
          const col = index % puzzle.size;
          const state: VisualState = given.has(index) ? "given" : (user[index] ?? "empty");
          const shaded = showShade && shade.has(index) && state !== "cat" && state !== "given";
          const conflict = conflicts.has(index);
          const hinted = hintIndex === index;
          const label = cellLabel(row, col, region, state);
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
              aria-label={label}
              aria-pressed={state === "cat" || state === "given"}
              className={[
                "relative flex min-h-0 min-w-0 items-center justify-center border-2 border-white",
                shaded ? "opacity-45" : "",
                conflict ? "ring-2 ring-[#d4534a] ring-inset" : "",
                hinted ? "hint-ring z-[1]" : "",
              ].join(" ")}
              style={{
                backgroundColor: REGION_META[region]?.color ?? "#f3e2b3",
                borderRadius: "22%",
              }}
            >
              {state === "given" ? <CatFace sleep /> : null}
              {state === "cat" ? <CatFace /> : null}
              {state === "mark" ? <MarkX /> : null}
              {shaded && state === "empty" ? (
                <span className="absolute bottom-[12%] h-1.5 w-1.5 rounded-full bg-[#3a2a24]/30" />
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function cellLabel(row: number, col: number, region: number, state: VisualState): string {
  const color = REGION_META[region]?.name ?? "色";
  const mark = state === "given" ? "おやすみ中のねこ" : state === "cat" ? "ねこ" : state === "mark" ? "×" : "空き";
  return `${row + 1}行目、${col + 1}列目、${color}、${mark}`;
}

