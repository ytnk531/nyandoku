import type { Page } from "@playwright/test";
import { RELEASE_NOTES } from "../src/release/notes.ts";
import { INTRO_TECHNIQUES } from "../src/game/technique-intro.ts";

/** The newest release note. A page that has "seen" it opens without the 新しくなったこと dialog. */
export const LATEST_NOTE_ID = RELEASE_NOTES.at(-1)!.id;

/** Every technique that has a first-time lesson. Seen them all, and no lesson dialog blocks the board. */
export const ALL_INTRO_TECHNIQUES: readonly string[] = INTRO_TECHNIQUES;

export type Skip = { rules?: boolean; notes?: boolean; techniques?: boolean };

/** The localStorage entries that mark the first-run dialogs as already seen. */
export function seenEntries({ rules = true, notes = true, techniques = true }: Skip = {}): Record<string, string> {
  const entries: Record<string, string> = {};
  if (rules) entries["nyandoku-rules-seen"] = "1";
  if (notes) entries["nyandoku-notes-seen"] = LATEST_NOTE_ID;
  if (techniques) entries["nyandoku-techniques-seen"] = JSON.stringify(ALL_INTRO_TECHNIQUES);
  return entries;
}

/**
 * Open every later page of this tab with the rules, the release note and the technique lessons
 * already seen, so no first-run dialog covers the screen. Adding a release note needs no test edits.
 */
export async function skipIntros(page: Pick<Page, "addInitScript">, skip: Skip = {}) {
  await page.addInitScript((entries) => {
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  }, seenEntries(skip));
}
