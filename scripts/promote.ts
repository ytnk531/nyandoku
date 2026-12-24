import { appendFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { promotedSha, testsVerdict, type Job } from "./deploy-plan.ts";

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

// Staging only gets a commit after its ci checks and e2e passed. Production builds the same
// commit with the same settings (only the stats site differs), so ci's result stands for it;
// running e2e again here only spent Actions minutes. smoke-live.ts checks production after.
const tests = await ciTestsOf(staging.sha);
if (tests !== "passed") {
  console.log(`::error title=本番への昇格::${staging.sha.slice(0, 12)} の ci（checks と e2e）が通ったと確かめられないので、出しません（${tests}）。`);
  process.exit(1);
}

const earlier = await earlierRunPromoting(staging.sha);
if (earlier) {
  writeOutput("promote", "false");
  console.log(`::notice title=本番への昇格::同じコミット ${staging.sha.slice(0, 12)} を先に始めた実行 ${earlier} が出すので、こちらは飛ばしました。`);
  process.exit(0);
}

writeOutput("promote", "true");
writeOutput("sha", staging.sha);
console.log(`promote ${staging.sha.slice(0, 12)}`);

/**
 * Several sessions dispatch this workflow at once. When an earlier run, still going, already
 * planned to promote the same commit, a second e2e and deploy only repeat it. Returns that
 * run's URL. Any doubt (no token, API trouble, its plan still running after 3 min) means no.
 */
async function earlierRunPromoting(sha: string): Promise<string | null> {
  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPOSITORY;
  const self = Number(process.env.GITHUB_RUN_ID);
  if (!token || !repo || !self) return null;
  const api = async (path: string) => {
    const response = await fetch(`https://api.github.com/repos/${repo}/${path}`, { headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json" } });
    return response.ok ? response : null;
  };
  const runs = ((await (await api("actions/workflows/release.yml/runs?per_page=20"))?.json()) as { workflow_runs?: { id: number; status: string; html_url: string }[] } | undefined)?.workflow_runs ?? [];
  for (const run of runs.filter((item) => item.id < self && item.status !== "completed")) {
    for (let tries = 0; tries < 12; tries += 1) {
      const jobs = ((await (await api(`actions/runs/${run.id}/jobs`))?.json()) as { jobs?: { id: number; name: string; status: string }[] } | undefined)?.jobs ?? [];
      const plan = jobs.find((job) => job.name === "plan");
      if (plan?.status === "completed") {
        const log = (await (await api(`actions/jobs/${plan.id}/logs`))?.text()) ?? "";
        if (promotedSha(log) === sha.slice(0, 12)) return run.html_url;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 15_000));
    }
  }
  return null;
}

/** How the commit's own ci run stands (checks and e2e only), or why that can't be told. */
async function ciTestsOf(sha: string): Promise<string> {
  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPOSITORY;
  if (!token || !repo) return "GITHUB_TOKEN がありません";
  const api = async (path: string) => {
    const response = await fetch(`https://api.github.com/repos/${repo}/${path}`, { headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json" } });
    return response.ok ? ((await response.json()) as Record<string, unknown>) : null;
  };
  const runs = ((await api(`actions/runs?head_sha=${sha}&per_page=20`))?.workflow_runs ?? []) as { id: number; name: string; event: string }[];
  // A commit can have more than one ci run (a push, then Run workflow): any that passed counts,
  // newest first. A push runs only the e2e its change can break, so when the night run, which runs
  // them all, failed on this commit, only a Run workflow after it can say otherwise.
  let last = "ci の実行が見つかりません";
  for (const run of runs.filter((item) => item.name === "ci" && item.event !== "pull_request")) {
    const jobs = ((await api(`actions/runs/${run.id}/jobs?per_page=50`))?.jobs ?? []) as Job[];
    last = testsVerdict(jobs);
    if (last === "passed" || (last === "failed" && run.event === "schedule")) return last;
  }
  return last;
}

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
