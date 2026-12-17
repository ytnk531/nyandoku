import { STORAGE_PREFIX } from "../env.ts";
import { honorFor, HONORS, type Honor } from "../game/honors.ts";
import { readItem, removeItem, writeItem } from "../local-store.ts";
import { grantAccessory, updateSave } from "../storage.ts";
import { signedInRankingId } from "./ranking.ts";

/** A gift given on this device whose notice has not been closed yet (honor id). */
export const GIFT_KEY = `${STORAGE_PREFIX}-gift-pending`;

/** The gift notice still to show, if any. */
export function pendingGift(): Honor | null {
  const id = readItem(GIFT_KEY);
  return HONORS.find((honor) => honor.id === id) ?? null;
}

export function giftSeen(): void {
  removeItem(GIFT_KEY);
}

/**
 * Gives an honored player their item, once: asks the ranking backend who this device is signed in
 * as (the id Firebase Auth vouches for, not anything stored in the save), and adds the item when
 * that id is honored and the save does not have it yet. A device that got the item from another
 * device through sync already has it, so the notice shows once per gift, not once per device.
 * Returns the honor when it was given just now. Quietly does nothing offline.
 */
export async function claimHonors(lookup: () => Promise<string | null> = () => signedInRankingId((id) => honorFor(id) !== undefined)): Promise<Honor | null> {
  let id: string | null;
  try {
    id = await lookup();
  } catch {
    return null;
  }
  const honor = honorFor(id);
  if (!honor) return null;
  let given = false;
  updateSave((save) => {
    given = grantAccessory(save, honor.accessory);
  });
  if (!given) return null;
  writeItem(GIFT_KEY, honor.id);
  return honor;
}
