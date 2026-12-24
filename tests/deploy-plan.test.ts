import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { DOCS_ONLY, onlyDocs, promotedSha, retryAfterMs, testsVerdict, type Job } from "../scripts/deploy-plan.ts";

const job = (name: string, status: string, conclusion: string | null = null): Job => ({ name, status, conclusion });

describe("testsVerdict", () => {
  it("passes when checks and every e2e shard succeeded, whatever the deploys do", () => {
    expect(testsVerdict([job("checks", "completed", "success"), job("e2e (1)", "completed", "success"), job("e2e (2)", "completed", "success"), job("deploy staging", "queued")])).toBe("passed");
  });
  it("fails as soon as one shard fails, even while others run", () => {
    expect(testsVerdict([job("checks", "in_progress"), job("e2e (1)", "completed", "failure"), job("e2e (2)", "in_progress")])).toBe("failed");
  });
  it("counts a cancelled test job as failed", () => {
    expect(testsVerdict([job("checks", "completed", "success"), job("e2e (1)", "completed", "cancelled")])).toBe("failed");
  });
  it("is still running until every test job is done", () => {
    expect(testsVerdict([job("checks", "completed", "success"), job("e2e (1)", "queued")])).toBe("running");
    expect(testsVerdict([])).toBe("running");
  });
  it("waits for the e2e that the plan job has yet to pick, and fails when it couldn't", () => {
    expect(testsVerdict([job("checks", "completed", "success"), job("plan", "in_progress")])).toBe("running");
    expect(testsVerdict([job("checks", "completed", "success"), job("plan", "completed", "success")])).toBe("running");
    expect(testsVerdict([job("checks", "completed", "success"), job("plan", "completed", "failure"), job("e2e", "completed", "skipped")])).toBe("failed");
  });
});

describe("retryAfterMs", () => {
  it("uses the Retry-After header first", () => {
    expect(retryAfterMs("30", '{"retry_after": 447}')).toBe(35_000);
  });
  it("falls back to deed.page's JSON body", () => {
    expect(retryAfterMs(null, '{"code":"rate_limited","retry_after":447}')).toBe(452_000);
  });
  it("waits 5 minutes when neither says", () => {
    expect(retryAfterMs(null, "Too Many Requests")).toBe(300_000);
    expect(retryAfterMs("soon", "{}")).toBe(300_000);
  });
});

describe("promotedSha", () => {
  it("reads the commit from a plan job's log", () => {
    const log = "2026-12-06T14:08:30.1Z ok gate\n2026-12-06T14:08:31.2Z promote c79ef8b0a1b2\n";
    expect(promotedSha(log)).toBe("c79ef8b0a1b2");
  });

  it("finds none when the plan promoted nothing", () => {
    expect(promotedSha("2026-12-06T14:08:31.2Z no change c79ef8b0a1b2\n")).toBeNull();
    expect(promotedSha("")).toBeNull();
  });
});

describe("onlyDocs", () => {
  it("matches the paths-ignore lists in ci.yml", () => {
    const workflow = readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");
    const lists = [...workflow.matchAll(/paths-ignore: (\[.*\])/g)].map((match) => JSON.parse(match[1]!) as string[]);
    expect(lists).toHaveLength(2);
    for (const list of lists) expect(list).toEqual([...DOCS_ONLY]);
  });

  it("takes docs, screenshots and Claude's notes, nothing that ships", () => {
    expect(onlyDocs(["README.md", "docs/release.md", "CLAUDE.md", ".claude/skills/visual-check/SKILL.md"])).toBe(true);
    expect(onlyDocs(["docs/screenshots/start.png", "docs/scores-hard.png"])).toBe(true);
    expect(onlyDocs(["docs/release-notes/x.json"])).toBe(false);
    expect(onlyDocs(["src/App.tsx", "README.md"])).toBe(false);
    expect(onlyDocs([])).toBe(false);
  });
});
