import { LESSON_COLORS, type Lesson } from "./technique-lessons.ts";
import { MarkX } from "./CatFace.tsx";

/** A lesson's small board: lit cells are where to look, × are what the technique rules out. */
export function LessonBoard({ lesson }: { lesson: Lesson }) {
  const rows = lesson.board.length;
  const cols = lesson.board[0]?.length ?? 0;
  const lit = new Set(lesson.lit);
  const marks = new Set(lesson.marks);
  return (
    <div className="mt-3 flex justify-center rounded-2xl bg-white p-3">
      {/* Cells shrink below 2rem when a large text setting would push the board out of its card. */}
      <div className="grid w-full justify-center gap-1 [forced-color-adjust:none]" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 2rem))` }} aria-hidden="true">
        {Array.from({ length: rows * cols }, (_, cell) => {
          const row = Math.floor(cell / cols);
          const col = cell % cols;
          const letter = lesson.board[row]?.[col] ?? "a";
          const on = lit.has(letter) || lit.has(`r${row}`);
          const marked = marks.has(`${row},${col}`);
          return (
            <span
              key={cell}
              className="flex aspect-square w-full items-center justify-center rounded-[7px]"
              style={{
                backgroundColor: LESSON_COLORS[letter] ?? "#ddd",
                opacity: on || marked ? 1 : 0.4,
                boxShadow: on ? "inset 0 0 0 2px rgba(255,255,255,0.95)" : undefined,
              }}
            >
              {marked ? <MarkX /> : null}
            </span>
          );
        })}
      </div>
    </div>
  );
}
