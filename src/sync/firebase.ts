import { initializeApp } from "firebase/app";
import {
  deleteUser,
  getAuth,
  GoogleAuthProvider,
  linkWithPopup,
  onAuthStateChanged,
  signInAnonymously,
  signInWithCredential,
  signInWithPopup,
  signOut as firebaseSignOut,
  type Auth,
  type User,
} from "firebase/auth";
import { collection, deleteDoc, doc, getCount, getDoc, getDocs, getFirestore, limit, orderBy, query, runTransaction, serverTimestamp, Timestamp, where, type DocumentData } from "firebase/firestore/lite";
import { STORAGE_PREFIX } from "../env.ts";
import { readItem, writeItem } from "../local-store.ts";
import { SCHEMA_VERSION } from "../storage.ts";
import { NotSignedIn, SignInCancelled, type Backend, type RankingBackend, type StoredEntry } from "./backend.ts";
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

const ANON_MARK = `${STORAGE_PREFIX}-anonymous-made`;

/**
 * The account this device writes under when no one signed in with Google: the one already here,
 * or a new anonymous one. Two tabs opening at once must not make two (each would get its own
 * server copy), so making one holds a lock across tabs, and a tab that finds another made one in
 * the last few seconds waits for Firebase to pass it over (it shares accounts between tabs every second or so).
 */
async function deviceUser(): Promise<User> {
  const run = async (): Promise<User> => {
    const user = await ready();
    if (user) return user;
    if (Date.now() - Number(readItem(ANON_MARK) ?? 0) < 10_000) {
      const shared = await new Promise<User | null>((resolve) => {
        const timer = window.setTimeout(() => {
          stop();
          resolve(null);
        }, 3000);
        const stop = onAuthStateChanged(auth, (next) => {
          if (!next) return;
          window.clearTimeout(timer);
          stop();
          resolve(next);
        });
      });
      if (shared) return shared;
    }
    const made = (await signInAnonymously(auth)).user;
    writeItem(ANON_MARK, String(Date.now()));
    return made;
  };
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  return locks ? locks.request("nyandoku-anonymous-account", run) : run();
}

/** The Google account signed in for sync. An anonymous account (made to join the ranking) is not one. */
async function googleUser(): Promise<User | null> {
  const user = await ready();
  return user && !user.isAnonymous ? user : null;
}

function rankingRef(uid: string) {
  return doc(db, "envs", CLOUD_ENV, "ranking", uid);
}

function readEntry(data: DocumentData | undefined): StoredEntry | null {
  if (!data) return null;
  const { cat, tag, points, clears, updatedAt } = data as Record<string, unknown>;
  if (typeof cat !== "string" || typeof tag !== "number" || typeof points !== "number" || typeof clears !== "number") return null;
  return { cat, tag, points, clears, at: updatedAt instanceof Timestamp ? updatedAt.toMillis() : 0 };
}

function cancelled(error: unknown): boolean {
  const code = (error as { code?: string }).code ?? "";
  return code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request" || code === "auth/user-cancelled";
}

function saveRef(uid: string) {
  return doc(db, "envs", CLOUD_ENV, "saves", uid);
}

async function signedIn(target: Auth): Promise<User> {
  await target.authStateReady();
  const user = target.currentUser;
  if (!user || user.isAnonymous) throw new NotSignedIn();
  return user;
}

/**
 * Reads the player's server copy, hands it to `update`, and writes the result in one transaction.
 * `rev` goes up by one per write (firestore.rules), so a device that read an older copy cannot
 * overwrite a newer one: the transaction runs again on the newer copy instead.
 */
async function exchangeAs(user: User, update: (remote: string | null) => Promise<string | null>): Promise<void> {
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
}

const backend: Backend = {
  async signIn() {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    const current = await ready();
    try {
      if (!current?.isAnonymous) return { id: (await signInWithPopup(auth, provider)).user.uid, keptAnonymous: false };
      // This device already has an anonymous account (server copy, ranking): when Google has not
      // been used here before, the Google account takes over the same id, server copy and entry included.
      try {
        return { id: (await linkWithPopup(current, provider)).user.uid, keptAnonymous: true };
      } catch (error) {
        const credential = (error as { code?: string }).code === "auth/credential-already-in-use" ? GoogleAuthProvider.credentialFromError(error as never) : null;
        if (!credential) throw error;
        // The Google account already has its own id (another device): this device's anonymous copy
        // and entry go (the save itself stays on the device and is joined with the account's next),
        // and the next ranking write lands on the account's entry.
        await deleteDoc(saveRef(current.uid)).catch(() => undefined);
        await deleteDoc(rankingRef(current.uid)).catch(() => undefined);
        await deleteUser(current).catch(() => undefined);
        return { id: (await signInWithCredential(auth, credential)).user.uid, keptAnonymous: false };
      }
    } catch (error) {
      if (cancelled(error)) throw new SignInCancelled();
      throw error;
    }
  },
  async currentUser() {
    return (await googleUser())?.uid ?? null;
  },
  async signOut() {
    await firebaseSignOut(auth);
  },
  async exchange(update) {
    await exchangeAs(await signedIn(auth), update);
  },
  async exchangeAnonymous(update) {
    const user = await deviceUser();
    if (!user.isAnonymous) throw new NotSignedIn();
    await exchangeAs(user, update);
  },
  async deleteCloud() {
    const user = await signedIn(auth);
    await deleteDoc(saveRef(user.uid));
    await deleteDoc(rankingRef(user.uid)).catch(() => undefined);
    try {
      await deleteUser(user);
    } catch {
      // Google asks for a fresh sign-in before an account can go; the save is gone either way.
      await firebaseSignOut(auth);
    }
  },
  async deleteAnonymous() {
    const user = await ready();
    if (!user?.isAnonymous) return;
    await deleteDoc(saveRef(user.uid));
    await deleteDoc(rankingRef(user.uid)).catch(() => undefined);
    await deleteUser(user).catch(() => firebaseSignOut(auth));
  },
};

export const ranking: RankingBackend = {
  async top(count) {
    const snapshot = await getDocs(query(collection(db, "envs", CLOUD_ENV, "ranking"), orderBy("points", "desc"), limit(count)));
    return snapshot.docs.flatMap((item) => {
      const entry = readEntry(item.data());
      return entry ? [{ ...entry, id: item.id }] : [];
    });
  },
  async above(points) {
    const snapshot = await getCount(query(collection(db, "envs", CLOUD_ENV, "ranking"), where("points", ">", points)));
    return snapshot.data().count;
  },
  async mine() {
    const user = await ready();
    if (!user) return null;
    const snapshot = await getDoc(rankingRef(user.uid));
    return { id: user.uid, entry: readEntry(snapshot.data()) };
  },
  async publish(build) {
    const user = await deviceUser();
    const ref = rankingRef(user.uid);
    return runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(ref);
      const next = build(user.uid, readEntry(snapshot.data()));
      transaction.set(ref, { cat: next.cat, tag: next.tag, points: next.points, clears: next.clears, updatedAt: serverTimestamp() });
      return { ...next, id: user.uid };
    });
  },
  async leave() {
    const user = await ready();
    if (!user) return;
    // Only the entry goes: the anonymous account also holds this device's server copy of the save.
    await deleteDoc(rankingRef(user.uid));
  },
};

export default backend;
