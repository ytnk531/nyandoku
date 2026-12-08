import { NOTES_KEY } from "../env.ts";
import { writeItem } from "../local-store.ts";
import type { ReleaseNote } from "../release/notes.ts";
import { Sheet, SheetTitle } from "./ui/sheet.tsx";

/** One note at a time: the newest, never the whole backlog of older ones. */
export function WhatsNew({ note, onClose }: { note: ReleaseNote; onClose: () => void }) {
  // Escape counts as "わかった": the same note should not come back. Notes before it count as read too.
  const close = () => {
    writeItem(NOTES_KEY, note.id);
    onClose();
  };
  return (
    <Sheet onClose={close}>
        <p className="text-xs font-black tracking-[0.14em] text-[#23735a]">お知らせ</p>
        <div tabIndex={0} aria-label="お知らせの本文" className="mt-2 max-h-[60vh] overflow-y-auto rounded-xl focus-visible:outline-2 focus-visible:outline-[#23735a]">
          <section>
            <SheetTitle className="text-lg font-black">{note.title}</SheetTitle>
            <ul className="mt-2 space-y-1.5 text-sm leading-6 text-[#7a635c]">
              {note.body.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>
        </div>
        <button
          type="button"
          data-testid="notes-close"
          className="mt-4 h-11 w-full rounded-full bg-[#3d302c] text-sm font-black text-white"
          onClick={close}
        >
          わかった
        </button>
    </Sheet>
  );
}
