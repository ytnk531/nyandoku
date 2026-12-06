import { NOTES_KEY } from "../env.ts";
import { writeItem } from "../local-store.ts";
import { RELEASE_NOTES, type ReleaseNote } from "../release/notes.ts";

export function unseenNotes(seenId: string | null, notes: readonly ReleaseNote[] = RELEASE_NOTES): ReleaseNote[] {
  if (notes.length === 0) return [];
  if (!seenId) return [...notes];
  const index = notes.findIndex((note) => note.id === seenId);
  if (index < 0) return [...notes];
  return notes.slice(index + 1);
}

export function WhatsNew({ notes, onClose }: { notes: readonly ReleaseNote[]; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#3d302c]/35 p-3 sm:items-center">
      <div role="dialog" aria-modal="true" aria-labelledby="whats-new-title" className="w-full max-w-md rounded-[28px] bg-[#fff7f4] p-4 shadow-[0_16px_40px_rgba(61,48,44,0.18)]">
        <p className="text-xs font-black tracking-[0.14em] text-[#23735a]">新しくなったこと</p>
        <div tabIndex={0} aria-label="新しくなったことの本文" className="mt-2 max-h-[60vh] space-y-4 overflow-y-auto rounded-xl focus-visible:outline-2 focus-visible:outline-[#23735a]">
          {notes.map((note) => (
            <section key={note.id}>
              <h2 id={note.id === notes[0]?.id ? "whats-new-title" : undefined} className="text-lg font-black">
                {note.title}
              </h2>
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
          onClick={() => {
            const latest = notes[notes.length - 1];
            if (latest) writeItem(NOTES_KEY, latest.id);
            onClose();
          }}
        >
          わかった
        </button>
      </div>
    </div>
  );
}
