import { NotSignedIn, SignInCancelled, type Backend, type RankingBackend, type StoredEntry } from "./backend.ts";

/**
 * The cloud of e2e builds (VITE_SYNC_FAKE=1): kept in this browser's localStorage, so a test can
 * read it from one page and hand it to another to stand in for a second device. Setting
 * `nyandoku-fake-cloud-cancel` makes the next sign-in act as if the player closed the popup.
 * The ranking is a JSON object of entries by id under `nyandoku-fake-ranking`; setting
 * `nyandoku-fake-ranking-down` makes every ranking call fail as if offline.
 */
const CLOUD = "nyandoku-fake-cloud";
const USER = "nyandoku-fake-cloud-user";
const CANCEL = "nyandoku-fake-cloud-cancel";
const RANKING = "nyandoku-fake-ranking";
const ANON = "nyandoku-fake-ranking-anon";
const DOWN = "nyandoku-fake-ranking-down";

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
    const user = localStorage.getItem(USER);
    if (user) writeEntries(Object.fromEntries(Object.entries(entries()).filter(([id]) => id !== user)));
    localStorage.removeItem(CLOUD);
    localStorage.removeItem(USER);
  },
};

function entries(): Record<string, StoredEntry> {
  if (localStorage.getItem(DOWN)) throw new Error("offline");
  return JSON.parse(localStorage.getItem(RANKING) ?? "{}") as Record<string, StoredEntry>;
}

function writeEntries(next: Record<string, StoredEntry>): void {
  localStorage.setItem(RANKING, JSON.stringify(next));
}

function signedInId(): string | null {
  return localStorage.getItem(USER) ?? localStorage.getItem(ANON);
}

export const ranking: RankingBackend = {
  async top(count) {
    return Object.entries(entries())
      .map(([id, entry]) => ({ ...entry, id }))
      .sort((a, b) => b.points - a.points)
      .slice(0, count);
  },
  async above(points) {
    return Object.values(entries()).filter((entry) => entry.points > points).length;
  },
  async mine() {
    const id = signedInId();
    return id ? { id, entry: entries()[id] ?? null } : null;
  },
  async publish(build) {
    const all = entries();
    let id = signedInId();
    if (!id) {
      id = "fake-anon";
      localStorage.setItem(ANON, id);
    }
    const next = build(id, all[id] ?? null);
    writeEntries({ ...all, [id]: { ...next, at: Date.now() } });
    return { ...next, id };
  },
  async leave() {
    const id = signedInId();
    if (!id) return;
    writeEntries(Object.fromEntries(Object.entries(entries()).filter(([key]) => key !== id)));
    localStorage.removeItem(ANON);
  },
};

export default backend;
