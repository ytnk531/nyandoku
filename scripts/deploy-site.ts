import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { releaseNoteIds } from "../src/release/notes.ts";

const SITES = ["nyandoku", "nyandoku-dev", "nyandoku-stg"] as const;
type Site = (typeof SITES)[number];

const siteArg = process.argv.find((arg) => arg.startsWith("--site="))?.slice("--site=".length);
const site = (siteArg ?? process.env.DEED_SITE) as Site | undefined;
if (!site || !SITES.includes(site)) {
  console.error("使い方: tsx scripts/deploy-site.ts --site=nyandoku|nyandoku-dev|nyandoku-stg");
  process.exit(1);
}

const tokenPath = process.env.DEED_TOKEN_FILE ?? "/cursor/stores/self/deed-page-token";
const token = (process.env.DEED_PAGE_TOKEN ?? readFileSync(tokenPath, "utf8")).trim();
if (!token) {
  console.error("DEED_PAGE_TOKEN がありません。CI のシークレットに、このサイトの所有者トークンを入れてください。");
  process.exit(1);
}

const sha = spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).stdout.trim() || "unknown";

// main's CI runs side by side, so an older commit can finish after a newer one has gone out.
// With --skip-if-older, don't put the site back to an older commit.
if (process.argv.includes("--skip-if-older")) {
  const deployed = await deployedSha(site);
  if (deployed && deployed !== sha && isAncestor(sha, deployed)) {
    console.log(`::notice title=deploy ${site}::${deployed.slice(0, 12)} の方が新しいので、${sha.slice(0, 12)} は出さずに終えます。`);
    process.exit(0);
  }
}
const env = site === "nyandoku-dev" ? "development" : site === "nyandoku-stg" ? "staging" : "production";
writeFileSync(
  "dist/release.json",
  JSON.stringify({ env, sha, builtAt: new Date().toISOString(), notes: releaseNoteIds() }),
);

const packed = spawnSync("tar", ["-C", "dist", "-czf", "-", "."], { maxBuffer: 8 * 1024 * 1024 });
if (packed.status !== 0) {
  throw new Error(packed.stderr.toString("utf8").slice(0, 500) || "tar failed");
}
if (packed.stdout.length > 4 * 1024 * 1024) {
  throw new Error(`archive is ${packed.stdout.length} bytes, over the 4MB cap`);
}

const response = await fetch(`https://deed.page/v1/sites/${site}`, {
  method: "PUT",
  headers: {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/gzip",
    "X-Client": "nyandoku",
  },
  body: packed.stdout,
});
const body = await response.text();
const safe = body.replace(/deed_tok_[A-Za-z0-9_-]+/g, "[redacted]");
if (!response.ok) {
  console.error(`deploy failed: HTTP ${response.status}`);
  console.error(safe.slice(0, 400));
  process.exit(1);
}
console.log(`deployed ${site} HTTP ${response.status} version ${response.headers.get("x-deed-version") ?? "unknown"} sha ${sha.slice(0, 12)}`);

async function deployedSha(name: Site): Promise<string | null> {
  try {
    const response = await fetch(`https://${name}.deed.page/release.json`, { cache: "no-store" });
    if (!response.ok) return null;
    const release = (await response.json()) as { sha?: string };
    return release.sha ?? null;
  } catch {
    return null;
  }
}

/** Whether `older` is an ancestor of `newer`. Fetches main first, since a checkout has only its own past. */
function isAncestor(older: string, newer: string): boolean {
  spawnSync("git", ["fetch", "--quiet", "--depth=200", "origin", "main"], { stdio: "inherit" });
  return spawnSync("git", ["merge-base", "--is-ancestor", older, newer]).status === 0;
}
