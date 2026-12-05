import clearNote from "../../docs/release-notes/2026-12-03-cats-and-clear.json";
import softerCat from "../../docs/release-notes/2026-12-03-softer-cat.json";
import spriteCat from "../../docs/release-notes/2026-12-03-sprite-cat.json";
import nextTap from "../../docs/release-notes/2026-12-03-next-tap.json";
import conflictNote from "../../docs/release-notes/2026-12-05-conflict-note.json";
import avatarsNote from "../../docs/release-notes/2026-12-05-avatars.json";
import ratingsNote from "../../docs/release-notes/2026-12-05-ratings.json";
import clearBannerNote from "../../docs/release-notes/2026-12-05-clear-banner.json";
import accessoriesNote from "../../docs/release-notes/2026-12-05-accessories.json";
import fiftyNote from "../../docs/release-notes/2026-12-05-fifty.json";

export type ReleaseNote = {
  id: string;
  date: string;
  title: string;
  body: string[];
};

export const RELEASE_NOTES: readonly ReleaseNote[] = [clearNote, softerCat, spriteCat, nextTap, conflictNote, avatarsNote, ratingsNote, clearBannerNote, accessoriesNote, fiftyNote];

export function releaseNoteIds(): string[] {
  return RELEASE_NOTES.map((note) => note.id);
}
