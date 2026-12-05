import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const site = process.argv.find((arg) => arg.startsWith("--site="))?.slice("--site=".length) ?? "nyandoku-stg";
const tokenPath = process.env.DEED_TOKEN_FILE ?? "/cursor/stores/self/deed-page-token";
const token = (process.env.DEED_PAGE_TOKEN ?? readFileSync(tokenPath, "utf8")).trim();
const target = resolve("src/data/feedback-summary.json");

const response = await fetch(`https://deed.page/v1/sites/${site}/forms?limit=200`, {
  headers: { Authorization: `Bearer ${token}` },
});
if (!response.ok) {
  console.log(`forms unavailable HTTP ${response.status}. ${target} was left as it is.`);
  process.exit(0);
}
const body = (await response.json()) as { submissions?: { fields?: Record<string, string>; spam?: boolean }[] };
const summary: Record<string, { good: number; ok: number; bad: number }> = {};
for (const submission of body.submissions ?? []) {
  if (submission.spam) continue;
  const fields = submission.fields ?? {};
  const puzzleId = fields.puzzleId;
  const rating = fields.rating;
  if (!puzzleId || (rating !== "good" && rating !== "ok" && rating !== "bad")) continue;
  const row = summary[puzzleId] ?? { good: 0, ok: 0, bad: 0 };
  row[rating] += 1;
  summary[puzzleId] = row;
}
writeFileSync(target, `${JSON.stringify(summary, null, 2)}\n`);
console.log(`wrote ${Object.keys(summary).length} puzzles to ${target}`);
