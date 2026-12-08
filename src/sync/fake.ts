import { NotSignedIn, SignInCancelled, type Backend } from "./backend.ts";

/**
 * The cloud of e2e builds (VITE_SYNC_FAKE=1): kept in this browser's localStorage, so a test can
 * read it from one page and hand it to another to stand in for a second device. Setting
 * `nyandoku-fake-cloud-cancel` makes the next sign-in act as if the player closed the popup.
 */
const CLOUD = "nyandoku-fake-cloud";
const USER = "nyandoku-fake-cloud-user";
const CANCEL = "nyandoku-fake-cloud-cancel";

const backend: Backend = {
  async signIn() {
    if (localStorage.getItem(CANCEL)) {
      localStorage.removeItem(CANCEL);
      throw new SignInCancelled();
    }
    localStorage.setItem(USER, "fake-user");
    return "fake-user";
  },
  async currentUser() {
    return localStorage.getItem(USER);
  },
  async signOut() {
    localStorage.removeItem(USER);
  },
  async exchange(update) {
    if (!localStorage.getItem(USER)) throw new NotSignedIn();
    const next = await update(localStorage.getItem(CLOUD));
    if (next !== null) localStorage.setItem(CLOUD, next);
  },
  async deleteCloud() {
    localStorage.removeItem(CLOUD);
    localStorage.removeItem(USER);
  },
};

export default backend;
