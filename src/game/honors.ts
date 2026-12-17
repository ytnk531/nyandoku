/**
 * Honors given by hand to particular players (docs/honors.md). Like the puzzles, this list ships
 * with the app version: nothing about it is stored where a device could write it.
 *
 * `uid` is the player's ranking id (the Firestore document id under envs/<env>/ranking, which
 * Firebase Auth makes and only that player can write). So:
 * - the badge on the ranking is drawn from the row's id, which nobody else can claim;
 * - the gift is added to a save only after the ranking backend says this device is signed in as
 *   that id.
 */
export type Honor = {
  /** Key for "already given" and the gift notice. Never reuse one. */
  id: string;
  uid: string;
  /** Shown next to the name on the ranking. */
  badge: string;
  /** Why, in a few words, for the gift notice. */
  reason: string;
  /** An exclusive accessory (src/game/accessories.ts). */
  accessory: string;
};

export const HONORS: readonly Honor[] = [
  {
    id: "first-full-clear-2026-12",
    // はちわれ401: first to clear all 145 levels before 番外 was added on 2026-12-17 (ranking #1).
    uid: "TNmmIcoaIDWu3tupHZufBYvfiO43",
    badge: "初代制覇",
    reason: "番外が増える前の145問を、だれよりも早く全部クリアしました。",
    accessory: "gold-crown",
  },
  // e2e builds: the fake ranking backend can sign in as this id.
  ...(import.meta.env.VITE_SYNC_FAKE === "1"
    ? [{ id: "e2e-honor", uid: "fake-honoree", badge: "初代制覇", reason: "テストのための贈り物です。", accessory: "gold-crown" }]
    : []),
];

export function honorFor(uid: string | null | undefined): Honor | undefined {
  return uid ? HONORS.find((honor) => honor.uid === uid) : undefined;
}
