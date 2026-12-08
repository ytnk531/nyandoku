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
