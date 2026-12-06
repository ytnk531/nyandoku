import { hashString } from "./daily.ts";

/** Six base-36 letters naming a board by its catalog hash, so counts survive a reordered ladder or a rebuilt board (src/stats.ts). */
export function boardKey(hash: string): string {
  return hashString(hash).toString(36).padStart(7, "0").slice(-6);
}
