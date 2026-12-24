import { spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { plan, readFiles, scenesEnv, shardsOf, type Plan } from "./affected.ts";

/**
 * CI's plan job: which e2e this run needs, and on how many shards. The change is measured from
 * the newest commit on main whose own ci run passed, not from the last push: if that one failed,
 * what it broke is still in, and has to be tested again before anything deploys.
 *
 * Everything runs at night (schedule) and on Run workflow, whenever the change can't be narrowed
 * down, and after a night run that failed, until the next night or Run workflow passes.
 */
/** Of tests on each machine: a bit over a minute with two workers. Setting one up takes 40 seconds more. */
const SHARD_SECONDS = 150;
const MAX_SHARDS = 8;

const git = (args: string[]) => {
  const result = spawnSync("git", args, { encoding: "utf8" });
  return result.status === 0 ? result.stdout.split("\n").filter(Boolean) : null;
};
const files = readFiles();
const { chosen, base } = await choose();
// The build itself, the way through one level and the size budget are checked every time.
const specs = chosen.specs.length > 0 ? chosen.specs : ["e2e/play.spec.ts"];
const shards = shardsOf({ ...chosen, specs }, files, { seconds: SHARD_SECONDS, most: MAX_SHARDS });

const total = [...files.keys()].filter((file) => /^e2e\/[^/]+\.spec\.ts$/.test(file)).length;
const line = chosen.full
  ? `すべての e2e を回します: ${chosen.full}`
  : `${base?.slice(0, 7)} からの変更に関わる e2e だけを回します: ${specs.length} / ${total} ファイル${chosen.scenes && chosen.scenes.length > 0 ? `、画面は ${chosen.scenes.join("・")}` : ""}`;
console.log(line, `\n${specs.join("\n")}\n${shards.map((shard) => JSON.stringify(shard)).join("\n")}`);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n\n${specs.map((spec) => `- ${spec}`).join("\n")}\n`);
if (process.env.GITHUB_OUTPUT) {
  appendFileSync(process.env.GITHUB_OUTPUT, `shards=${JSON.stringify(shards)}\nscenes<<SCENES_END\n${scenesEnv(chosen)}\nSCENES_END\n`);
}

async function choose(): Promise<{ chosen: Plan; base?: string }> {
  const all = (full: string) => ({ chosen: { ...plan([], files), full } });
  const event = process.env.GITHUB_EVENT_NAME;
  if (event === "schedule") return all("夜の全部の確認");
  if (event === "workflow_dispatch") return all("手動の実行");
  try {
    const night = (await runs("event=schedule&status=completed&per_page=1"))[0];
    if (night && night.conclusion !== "success") {
      const since = (await runs("event=workflow_dispatch&status=success&per_page=1"))[0];
      if (!since || since.created_at < night.created_at) return all("夜の確認が落ちたままです");
    }
    for (const run of await runs("branch=main&status=success&per_page=30")) {
      if (run.event === "pull_request" || !git(["merge-base", "--is-ancestor", run.head_sha, "HEAD"])) continue;
      const changed = git(["diff", "--name-only", "--no-renames", run.head_sha, "HEAD"]);
      if (!changed) break;
      // The same commit again (a re-run after a pass) has nothing new to test.
      if (changed.length === 0) return { chosen: { full: "", specs: [], scenes: [] }, base: run.head_sha };
      return { chosen: plan(changed, files), base: run.head_sha };
    }
    return all("通った実行が近くに見つかりません");
  } catch (error) {
    return all(`前の実行を調べられません（${error instanceof Error ? error.message : error}）`);
  }
}

type Run = { head_sha: string; conclusion: string; event: string; created_at: string };
async function runs(query: string): Promise<Run[]> {
  const response = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/actions/workflows/ci.yml/runs?${query}`, {
    headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, accept: "application/vnd.github+json" },
  });
  if (!response.ok) throw new Error(`GitHub ${response.status}`);
  return ((await response.json()) as { workflow_runs: Run[] }).workflow_runs;
}
