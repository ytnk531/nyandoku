import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { commitNote, missingReleaseNotes } from "../src/release/gate.ts";
import { releaseNoteIds } from "../src/release/notes.ts";

const since = process.argv.find((arg) => arg.startsWith("--since="))?.slice("--since=".length) ?? "";
const until = process.argv.find((arg) => arg.startsWith("--until="))?.slice("--until=".length) ?? "HEAD";
const range = since ? `${since}..${until}` : until;
const log = spawnSync("git", ["log", "--format=%H%x1e%B%x1d", range], { encoding: "utf8" });
if (log.status !== 0) {
  console.error(log.stderr.trim() || "git log に失敗しました");
  process.exit(1);
}

const commits = log.stdout
  .split("\x1d")
  .map((block) => block.trim())
  .filter(Boolean)
  .map((block) => {
    const split = block.indexOf("\x1e");
    const sha = block.slice(0, split).trim();
    const message = block.slice(split + 1);
    return commitNote(sha, message);
  });

const files = readdirSync("docs/release-notes").filter((name) => name.endsWith(".json")).map((name) => name.replace(/\.json$/, ""));
const bundled = new Set(releaseNoteIds());
const problems = missingReleaseNotes(commits, releaseNoteIds());
for (const file of files) {
  if (!bundled.has(file)) problems.push(`docs/release-notes/${file}.json がアプリのリリースノートに入っていません`);
}
for (const id of bundled) {
  if (!files.includes(id)) problems.push(`アプリのノート ${id} に対応する docs/release-notes がありません`);
}

if (problems.length > 0) {
  console.error("リリースノートが揃うまで本番へ出せません。");
  for (const problem of problems) console.error(`- ${problem}`);
  process.exit(1);
}
console.log(`release gate ok (${commits.filter((commit) => commit.experience).length} experience commits)`);
