import clearNote from "../../docs/release-notes/2026-12-03-cats-and-clear.json";

export type ReleaseNote = {
  id: string;
  date: string;
  title: string;
  body: string[];
};

export const RELEASE_NOTES: readonly ReleaseNote[] = [clearNote];

export function releaseNoteIds(): string[] {
  return RELEASE_NOTES.map((note) => note.id);
}
