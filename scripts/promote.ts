import { appendFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

type ReleaseFile = { sha?: string; env?: string };

const stagingUrl = process.env.STAGING_RELEASE_URL ?? "https://nyandoku-stg.deed.page/release.json";
const productionUrl = process.env.PRODUCTION_RELEASE_URL ?? "https://nyandoku.deed.page/release.json";

const staging = await readRelease(stagingUrl);
if (!staging?.sha) {
  console.error("ステージングの release.json が読めません。先にステージングへ出してください。");
  process.exit(1);
}
const production = await readRelease(productionUrl);
if (production?.sha === staging.sha) {
  writeOutput("promote", "false");
  console.log(`no change ${staging.sha.slice(0, 12)}`);
  process.exit(0);
}

const gate = spawnSync("npx", ["tsx", "scripts/release-gate.ts", `--since=${production?.sha ?? ""}`, `--until=${staging.sha}`], {
  stdio: "inherit",
});
if (gate.status !== 0) process.exit(gate.status ?? 1);

writeOutput("promote", "true");
writeOutput("sha", staging.sha);
console.log(`promote ${staging.sha.slice(0, 12)}`);

async function readRelease(url: string): Promise<ReleaseFile | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    return (await response.json()) as ReleaseFile;
  } catch {
    return null;
  }
}

function writeOutput(key: string, value: string) {
  const path = process.env.GITHUB_OUTPUT;
  if (!path) return;
  appendFileSync(path, `${key}=${value}\n`);
}
