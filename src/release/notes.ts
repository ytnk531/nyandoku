import clearNote from "../../docs/release-notes/2026-12-03-cats-and-clear.json";
import softerCat from "../../docs/release-notes/2026-12-03-softer-cat.json";
import spriteCat from "../../docs/release-notes/2026-12-03-sprite-cat.json";
import nextTap from "../../docs/release-notes/2026-12-03-next-tap.json";
import conflictNote from "../../docs/release-notes/2026-12-05-conflict-note.json";

export type ReleaseNote = {
  id: string;
  date: string;
  title: string;
  body: string[];
};

export const RELEASE_NOTES: readonly ReleaseNote[] = [clearNote, softerCat, spriteCat, nextTap, conflictNote];

export function releaseNoteIds(): string[] {
  return RELEASE_NOTES.map((note) => note.id);
}
