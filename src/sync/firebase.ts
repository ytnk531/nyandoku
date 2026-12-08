import { initializeApp } from "firebase/app";
import { deleteUser, getAuth, GoogleAuthProvider, signInWithPopup, signOut as firebaseSignOut, type Auth, type User } from "firebase/auth";
import { deleteDoc, doc, getFirestore, runTransaction, serverTimestamp } from "firebase/firestore/lite";
import { SCHEMA_VERSION } from "../storage.ts";
import { NotSignedIn, SignInCancelled, type Backend } from "./backend.ts";
import { CLOUD_ENV, FIREBASE_CONFIG } from "./config.ts";

/**
 * Loaded only when the player opens sync or has signed in before (import() from sync.ts), so
 * the Firebase SDK never weighs on the first screen.
 *
 * Sign-in uses a popup: the redirect flow needs third-party storage that Safari, Chrome and
 * Firefox now block on hosts other than Firebase Hosting, and nyandoku is served by deed.page.
 */
const app = initializeApp(FIREBASE_CONFIG);
const auth = getAuth(app);
const db = getFirestore(app);

function ready(): Promise<User | null> {
  return auth.authStateReady().then(() => auth.currentUser);
}

function saveRef(uid: string) {
  return doc(db, "envs", CLOUD_ENV, "saves", uid);
}

async function signedIn(target: Auth): Promise<User> {
  await target.authStateReady();
  const user = target.currentUser;
  if (!user) throw new NotSignedIn();
  return user;
}

const backend: Backend = {
  async signIn() {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    try {
      const result = await signInWithPopup(auth, provider);
      return result.user.uid;
    } catch (error) {
      const code = (error as { code?: string }).code ?? "";
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request" || code === "auth/user-cancelled") throw new SignInCancelled();
      throw error;
    }
  },
  async currentUser() {
    return (await ready())?.uid ?? null;
  },
  async signOut() {
    await firebaseSignOut(auth);
  },
  async exchange(update) {
    const user = await signedIn(auth);
    const ref = saveRef(user.uid);
    await runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(ref);
      const data = snapshot.exists() ? (snapshot.data() as { save?: unknown; rev?: unknown }) : null;
      const remote = typeof data?.save === "string" ? data.save : null;
      const next = await update(remote);
      if (next === null) return;
      const rev = typeof data?.rev === "number" ? data.rev + 1 : 1;
      transaction.set(ref, { save: next, schemaVersion: SCHEMA_VERSION, rev, updatedAt: serverTimestamp() });
    });
  },
  async deleteCloud() {
    const user = await signedIn(auth);
    await deleteDoc(saveRef(user.uid));
    try {
      await deleteUser(user);
    } catch {
      // Google asks for a fresh sign-in before an account can go; the save is gone either way.
      await firebaseSignOut(auth);
    }
  },
};

export default backend;
