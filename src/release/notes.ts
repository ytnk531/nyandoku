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
import doubleTapNote from "../../docs/release-notes/2026-12-05-double-tap.json";
import livesNote from "../../docs/release-notes/2026-12-05-lives.json";
import lookNote from "../../docs/release-notes/2026-12-06-look.json";
import clearerNote from "../../docs/release-notes/2026-12-06-clearer.json";
import marksNote from "../../docs/release-notes/2026-12-06-marks.json";
import switchNote from "../../docs/release-notes/2026-12-06-switch.json";
import thoughtfulNote from "../../docs/release-notes/2026-12-06-thoughtful.json";
import keyTechniqueNote from "../../docs/release-notes/2026-12-06-key-technique.json";
import teachingHintNote from "../../docs/release-notes/2026-12-06-teaching-hint.json";
import autoMarkNote from "../../docs/release-notes/2026-12-06-auto-mark.json";
import ultraRampNote from "../../docs/release-notes/2026-12-06-ultra-ramp.json";
import screensNote from "../../docs/release-notes/2026-12-06-screens.json";
import dragEraseNote from "../../docs/release-notes/2026-12-06-drag-erase.json";
import techniquesNote from "../../docs/release-notes/2026-12-06-techniques.json";
import givenMarksNote from "../../docs/release-notes/2026-12-06-given-marks.json";
import ladderNote from "../../docs/release-notes/2026-12-06-ladder.json";
import colorShapesNote from "../../docs/release-notes/2026-12-06-color-shapes.json";

export type ReleaseNote = {
  id: string;
  date: string;
  title: string;
  body: string[];
};

export const RELEASE_NOTES: readonly ReleaseNote[] = [clearNote, softerCat, spriteCat, nextTap, conflictNote, avatarsNote, ratingsNote, clearBannerNote, accessoriesNote, fiftyNote, doubleTapNote, livesNote, lookNote, clearerNote, marksNote, switchNote, thoughtfulNote, keyTechniqueNote, teachingHintNote, autoMarkNote, ultraRampNote, screensNote, dragEraseNote, techniquesNote, givenMarksNote, ladderNote, colorShapesNote];

export function releaseNoteIds(): string[] {
  return RELEASE_NOTES.map((note) => note.id);
}
