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
