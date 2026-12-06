import { NOTES_KEY } from "../env.ts";
import { writeItem } from "../local-store.ts";
import { RELEASE_NOTES, type ReleaseNote } from "../release/notes.ts";
import { Sheet, SheetTitle } from "./ui/sheet.tsx";

export function unseenNotes(seenId: string | null, notes: readonly ReleaseNote[] = RELEASE_NOTES): ReleaseNote[] {
  if (notes.length === 0) return [];
  if (!seenId) return [...notes];
  const index = notes.findIndex((note) => note.id === seenId);
  if (index < 0) return [...notes];
  return notes.slice(index + 1);
}

export function WhatsNew({ notes, onClose }: { notes: readonly ReleaseNote[]; onClose: () => void }) {
  // Escape counts as "わかった": the same notes should not come back.
  const close = () => {
    const latest = notes[notes.length - 1];
    if (latest) writeItem(NOTES_KEY, latest.id);
    onClose();
  };
  return (
    <Sheet onClose={close}>
        <p className="text-xs font-black tracking-[0.14em] text-[#23735a]">新しくなったこと</p>
        <div tabIndex={0} aria-label="新しくなったことの本文" className="mt-2 max-h-[60vh] space-y-4 overflow-y-auto rounded-xl focus-visible:outline-2 focus-visible:outline-[#23735a]">
          {notes.map((note) => (
            <section key={note.id}>
              {note.id === notes[0]?.id ? (
                <SheetTitle className="text-lg font-black">{note.title}</SheetTitle>
              ) : (
                <h2 className="text-lg font-black">{note.title}</h2>
              )}
              <ul className="mt-2 space-y-1.5 text-sm leading-6 text-[#7a635c]">
                {note.body.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </section>
          ))}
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
