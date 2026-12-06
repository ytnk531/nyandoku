import { resolve } from "node:path";

/**
 * Where e2e screenshots go.
 *
 * By default every screenshot lands in `.artifacts/` (gitignored), so running e2e never
 * dirties `docs/`. `npm run docs:images` sets NYANDOKU_WRITE_DOCS=1 to refresh the
 * screenshots that docs and the README show.
 */
const writeDocs = process.env.NYANDOKU_WRITE_DOCS === "1";

/** A screenshot that docs/screenshots/ keeps. */
export function docShot(name: string): string {
  return writeDocs ? resolve("docs/screenshots", name) : resolve(".artifacts/screenshots", name);
}

/** A screenshot only for looking at after a run. Never committed. */
export function artifactShot(name: string): string {
  return resolve(".artifacts/e2e", name);
}
