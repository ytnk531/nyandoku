import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { releaseNoteIds } from "../src/release/notes.ts";
import { onlyDocs, retryAfterMs } from "./deploy-plan.ts";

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

// deed.page's Free plan takes at most 12 publishes per site per hour, and several sessions push
// to main in a row. So a CI deploy (--latest-only) waits a moment for newer pushes, then leaves the
// publish to the newest commit's own run (DEPLOY_SETTLE_MS=0 skips the wait, for a second site); an older commit that finishes late never overwrites a
// newer one (--skip-if-older). A 429 is retried after the wait the server asks for.
const latestOnly = process.argv.includes("--latest-only");
const skipIfOlder = process.argv.includes("--skip-if-older") || latestOnly;
const settleMs = latestOnly ? Number(process.env.DEPLOY_SETTLE_MS ?? 60_000) : 0;
const MAX_WAIT_MS = 20 * 60_000;

if (settleMs > 0) {
  console.log(`waiting ${Math.round(settleMs / 1000)}s for newer pushes to main`);
  await sleep(settleMs);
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

const started = Date.now();
for (let attempt = 1; ; attempt += 1) {
  if (await superseded()) process.exit(0);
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
  if (response.ok) {
    console.log(`deployed ${site} HTTP ${response.status} version ${response.headers.get("x-deed-version") ?? "unknown"} sha ${sha.slice(0, 12)}`);
    await verifyLive(site as Site);
    // Then open it in Chrome as a new player would (home, a puzzle, the Service Worker).
    const smoke = spawnSync("npx", ["tsx", "scripts/smoke-live.ts", `--url=https://${site}.deed.page/`], { stdio: "inherit" });
    if (smoke.status !== 0) process.exit(smoke.status ?? 1);
    break;
  }
  const waitMs = response.status === 429 ? retryAfterMs(response.headers.get("retry-after"), body) : null;
  if (waitMs === null || Date.now() - started + waitMs > MAX_WAIT_MS) {
    console.error(`deploy failed: HTTP ${response.status}`);
    console.error(safe.slice(0, 400));
    process.exit(1);
  }
  console.log(`::notice title=deploy ${site}::公開の回数の上限（1時間に12回）に当たったので、${Math.round(waitMs / 1000)} 秒待ってからもう一度出します（${attempt} 回目）。`);
  await sleep(waitMs);
}

/** Whether this commit should leave the publish to a newer one. */
async function superseded(): Promise<boolean> {
  if (latestOnly && (await newerHeadWillDeploy())) return true;
  if (skipIfOlder) {
    const deployed = await deployedSha(site as Site);
    if (deployed === sha) {
      console.log(`::notice title=deploy ${site}::${sha.slice(0, 12)} はもう出ているので、出し直しません。`);
      return true;
    }
    if (deployed && isAncestor(sha, deployed)) {
      console.log(`::notice title=deploy ${site}::${deployed.slice(0, 12)} の方が新しいので、${sha.slice(0, 12)} は出さずに終えます。`);
      return true;
    }
  }
  return false;
}

/**
 * Whether main has moved past this commit to one whose own ci run will publish. That run tests
 * the newer commit and publishes it (with this one inside) if it passes; if it fails, the site
 * stays where it is until the next green push. Waiting here for its tests would bill a runner
 * for minutes per push, and Actions minutes ran out on a busy night. A newer commit that only
 * touches docs gets no ci run (paths-ignore in ci.yml), so it doesn't count.
 */
async function newerHeadWillDeploy(): Promise<boolean> {
  const head = spawnSync("git", ["ls-remote", "origin", "refs/heads/main"], { encoding: "utf8" }).stdout.split(/\s/)[0];
  if (!head || head === sha) return false;
  spawnSync("git", ["fetch", "--quiet", "--depth=200", "origin", "main"]);
  const changed = spawnSync("git", ["diff", "--name-only", sha, head], { encoding: "utf8" });
  if (changed.status === 0 && onlyDocs(changed.stdout.split("\n").filter(Boolean))) return false;
  console.log(`::notice title=deploy ${site}::main の先頭が ${head.slice(0, 12)} に進んだので、${sha.slice(0, 12)} は出さずに、そのコミットの ci に公開を任せます。`);
  return true;
}

/**
 * Check from outside that the site now serves this build: release.json has this sha, and the
 * page and the scripts it loads answer 200. Cloud sessions can't reach *.deed.page, so this log
 * line is how they know a publish really went live.
 */
async function verifyLive(name: Site) {
  const origin = `https://${name}.deed.page`;
  const deadline = Date.now() + 90_000;
  let live: string | null = null;
  while (Date.now() < deadline) {
    live = await deployedSha(name);
    if (live === sha) break;
    await sleep(5_000);
  }
  if (live !== sha) {
    console.error(`::error title=deploy ${name}::公開のあと90秒たっても ${origin}/release.json が ${live?.slice(0, 12) ?? "読めない"} のままで、${sha.slice(0, 12)} になりません。`);
    process.exit(1);
  }
  const page = await fetch(`${origin}/?verify=${sha.slice(0, 8)}`, { cache: "no-store" });
  const html = page.ok ? await page.text() : "";
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map((match) => match[1]!);
  const broken: string[] = [];
  if (!page.ok) broken.push(`/ HTTP ${page.status}`);
  if (page.ok && assets.length === 0) broken.push("/ に assets のスクリプトがありません");
  for (const path of assets) {
    const asset = await fetch(`${origin}${path}`, { method: "HEAD", cache: "no-store" });
    if (!asset.ok) broken.push(`${path} HTTP ${asset.status}`);
  }
  if (broken.length > 0) {
    console.error(`::error title=deploy ${name}::${origin} の公開は sha ${sha.slice(0, 12)} になったが、読めないものがあります: ${broken.join(", ")}`);
    process.exit(1);
  }
  console.log(`verified ${origin}: release.json ${sha.slice(0, 12)}, page and ${assets.length} assets 200`);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function deployedSha(name: Site): Promise<string | null> {
  try {
    const response = await fetch(`https://${name}.deed.page/release.json?t=${Date.now()}`, { cache: "no-store" });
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
