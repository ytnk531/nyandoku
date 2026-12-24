/** Pure decisions behind scripts/deploy-site.ts, kept apart so tests/deploy-plan.test.ts can check them. */

export type Job = { name: string; status: string; conclusion: string | null };
export type Verdict = "passed" | "failed" | "running";

/** How a commit's ci run stands, from its jobs: only checks and the e2e shards count, not the deploys. */
export function testsVerdict(jobs: readonly Job[]): Verdict {
  const tests = jobs.filter((job) => job.name === "checks" || job.name === "plan" || job.name.startsWith("e2e"));
  if (tests.some((job) => job.status === "completed" && job.conclusion !== "success")) return "failed";
  // The e2e jobs only appear once the plan job has picked them.
  return tests.some((job) => job.name.startsWith("e2e")) && tests.every((job) => job.status === "completed") ? "passed" : "running";
}

/** The wait a 429 asks for, in ms: the Retry-After header, else the JSON body's retry_after, plus 5 s; 5 min when neither says. */
export function retryAfterMs(retryAfterHeader: string | null, body: string): number {
  const header = Number(retryAfterHeader);
  if (retryAfterHeader && Number.isFinite(header) && header > 0) return header * 1000 + 5_000;
  try {
    const seconds = Number((JSON.parse(body) as { retry_after?: number }).retry_after);
    if (Number.isFinite(seconds) && seconds > 0) return seconds * 1000 + 5_000;
  } catch {
    // not JSON
  }
  return 5 * 60_000;
}

/** The commit a release plan job said it promotes ("promote <12 hex>" in scripts/promote.ts), from its log. */
export function promotedSha(log: string): string | null {
  return /(?:^|\s)promote ([0-9a-f]{12})\b/m.exec(log)?.[1] ?? null;
}

/**
 * Paths a push may change without running ci (paths-ignore in .github/workflows/ci.yml; a test
 * keeps the two lists the same). None of them is part of the built site.
 */
export const DOCS_ONLY = ["**/*.md", "docs/screenshots/**", "docs/*.png", ".claude/**"] as const;

/** Whether every changed path is in DOCS_ONLY. An empty change is not docs-only. */
export function onlyDocs(paths: readonly string[]): boolean {
  const patterns = DOCS_ONLY.map(
    (glob) => new RegExp(`^${glob.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*\//g, "(?:.*/)?").replace(/\*\*/g, ".*").replace(/(?<!\.)\*/g, "[^/]*")}$`),
  );
  return paths.length > 0 && paths.every((path) => patterns.some((pattern) => pattern.test(path)));
}
