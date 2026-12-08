/**
 * Where a signed-in player's save lives between devices. The real one is Firebase
 * (src/sync/firebase.ts); e2e builds swap in src/sync/fake.ts so no test reaches the network.
 */
export type Backend = {
  /** Opens the Google sign-in and returns the player's id. Throws SignInCancelled when they close it. */
  signIn(): Promise<string>;
  /** The signed-in player's id, or null. */
  currentUser(): Promise<string | null>;
  signOut(): Promise<void>;
  /**
   * Reads the cloud copy, hands it to `update`, and writes what `update` returns (null: leave it)
   * as one transaction: if another device wrote in between, the whole step runs again.
   */
  exchange(update: (remote: string | null) => Promise<string | null>): Promise<void>;
  /** Removes the cloud copy and the sign-in account. */
  deleteCloud(): Promise<void>;
};

/** A ranking entry as stored, with when it was last written (ms). */
export type StoredEntry = { cat: string; tag: number; points: number; clears: number; at: number };

/**
 * The public ranking (docs/ranking.md). Anyone may read it; a player who joins writes one entry
 * under their id: the Google account's when signed in for sync, otherwise an anonymous account
 * made on this device when they join.
 */
export type RankingBackend = {
  /** The best entries, most points first. */
  top(count: number): Promise<(StoredEntry & { id: string })[]>;
  /** How many entries have more points than `points`. */
  above(points: number): Promise<number>;
  /** The id this device would write as (null before joining), and its entry if it has one. */
  mine(): Promise<{ id: string; entry: StoredEntry | null } | null>;
  /**
   * Signs in anonymously when nobody is signed in, reads the player's entry, and writes what
   * `build` makes of it, as one transaction. Returns what was written.
   */
  publish(build: (id: string, previous: StoredEntry | null) => Omit<StoredEntry, "at">): Promise<Omit<StoredEntry, "at"> & { id: string }>;
  /** Removes the entry, and the anonymous account if that is what wrote it. */
  leave(): Promise<void>;
};

export class SignInCancelled extends Error {
  constructor() {
    super("sign-in cancelled");
  }
}

export class NotSignedIn extends Error {
  constructor() {
    super("not signed in");
  }
}
